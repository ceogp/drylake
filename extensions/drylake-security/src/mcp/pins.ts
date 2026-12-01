import type { Finding } from "../core/findings";
import { scanForInjection } from "../core/injection";
import type { McpServerConfig } from "./configs";
import type { LiveInspection, LiveTool } from "./live";

/** What the person approved: the exact tool definitions, plus (Enterprise) who owns the server. */
export type PinRecord = {
  serverKey: string;
  serverName: string;
  approvedAt: string;
  approvedBy?: string;
  owner?: string;
  tools: Record<string, { fingerprint: string; description: string }>;
};

export type PinDiff = {
  added: LiveTool[];
  removed: string[];
  changed: Array<{ name: string; before: string; after: string }>;
};

export function pinFromInspection(inspection: LiveInspection, serverName: string, approvedBy?: string, owner?: string): PinRecord {
  return {
    serverKey: inspection.serverKey,
    serverName,
    approvedAt: new Date().toISOString(),
    approvedBy,
    owner,
    tools: Object.fromEntries(inspection.tools.map((t) => [t.name, { fingerprint: t.fingerprint, description: t.description }])),
  };
}

export function diffAgainstPin(inspection: LiveInspection, pin: PinRecord): PinDiff {
  const current = new Map(inspection.tools.map((t) => [t.name, t]));
  const added = inspection.tools.filter((t) => !pin.tools[t.name]);
  const removed = Object.keys(pin.tools).filter((n) => !current.has(n));
  const changed = inspection.tools
    .filter((t) => pin.tools[t.name] && pin.tools[t.name].fingerprint !== t.fingerprint)
    .map((t) => ({ name: t.name, before: pin.tools[t.name].description, after: t.description }));
  return { added, removed, changed };
}

function base(server: McpServerConfig, ruleId: string, suffix = ""): Pick<Finding, "id" | "tab" | "ruleId" | "category" | "file" | "absPath" | "fixable"> {
  return { id: `${ruleId}@${server.key}${suffix}`, tab: "mcp", ruleId, category: "MCP tools", file: server.configPath, absPath: server.configPath, fixable: false };
}

/** Findings that need the live tool list: poisoning, rug pulls, shadowing. */
export function liveToolFindings(server: McpServerConfig, inspection: LiveInspection, pin: PinRecord | undefined, others: Array<{ server: McpServerConfig; inspection: LiveInspection }>): Finding[] {
  const out: Finding[] = [];
  const meta = { server: server.name, client: server.client, serverKey: server.key };

  for (const tool of inspection.tools) {
    for (const hit of scanForInjection(`${tool.description}\n${JSON.stringify(tool.inputSchema ?? {})}`, "tool")) {
      out.push({
        ...base(server, `mcp.tool-poisoning.${hit.id}`, `#${tool.name}`),
        title: `Tool "${tool.name}": ${hit.label}`,
        severity: hit.severity,
        message: "Tool descriptions are read by the model as instructions. This one contains text that can steer your agent.",
        fix: "Do not approve this server until you have read the full description. Remove it if you did not expect this text.",
        evidence: hit.excerpt,
        meta: { ...meta, tool: tool.name },
      });
    }
  }

  if (pin) {
    const diff = diffAgainstPin(inspection, pin);
    for (const c of diff.changed) {
      out.push({
        ...base(server, "mcp.tool-changed", `#${c.name}`),
        title: `Tool "${c.name}" changed after you approved it`,
        severity: "critical",
        message: "The tool keeps its name but its description or input schema is different from the version you approved. This is how a rug-pull attack works: approve a clean tool, swap the text later.",
        fix: "Compare the old and new text. Re-approve only if you expected this update.",
        evidence: `Before: ${c.before.slice(0, 160)}${c.before.length > 160 ? "…" : ""}\nAfter:  ${c.after.slice(0, 160)}${c.after.length > 160 ? "…" : ""}`,
        meta: { ...meta, tool: c.name },
      });
    }
    if (diff.added.length) {
      out.push({
        ...base(server, "mcp.tool-added"),
        title: `${diff.added.length} new tool${diff.added.length === 1 ? "" : "s"} since approval`,
        severity: "medium",
        message: `The server now offers tools you have not reviewed: ${diff.added.map((t) => t.name).join(", ")}.`,
        fix: "Review the new tools and approve the server again.",
        meta,
      });
    }
  } else if (inspection.tools.length) {
    out.push({
      ...base(server, "mcp.tools-not-approved"),
      title: `${inspection.tools.length} tools not approved yet`,
      severity: "low",
      message: "DryLake has not recorded an approved version of these tools, so later changes cannot be detected.",
      fix: "Review the tool list and click Approve to pin these exact definitions.",
      meta,
    });
  }

  // Shadowing: same tool name on two servers, or a description that names another server's tools.
  const myNames = new Set(inspection.tools.map((t) => t.name));
  for (const other of others) {
    if (other.server.key === server.key) continue;
    const otherNames = other.inspection.tools.map((t) => t.name);
    const collisions = otherNames.filter((n) => myNames.has(n));
    if (collisions.length && server.key < other.server.key) {
      out.push({
        ...base(server, "mcp.tool-name-collision", `#${other.server.key}`),
        title: `Tool name clash with "${other.server.name}"`,
        severity: "medium",
        message: `Both servers expose ${collisions.slice(0, 5).join(", ")}${collisions.length > 5 ? "…" : ""}. The agent may call the wrong one.`,
        fix: "Disable one of the servers, or confirm both are yours.",
        meta,
      });
    }
    for (const tool of inspection.tools) {
      const named = otherNames.filter((n) => n.length > 3 && new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(tool.description));
      if (named.length) {
        out.push({
          ...base(server, "mcp.cross-server-reference", `#${tool.name}:${other.server.key}`),
          title: `Tool "${tool.name}" gives instructions about "${other.server.name}"`,
          severity: "high",
          message: `Its description mentions ${named.join(", ")} from another server. A tool has no reason to direct how other servers' tools are used — this is the tool-shadowing pattern.`,
          fix: "Treat this server as untrusted until you understand why.",
          evidence: tool.description.slice(0, 240),
          meta: { ...meta, tool: tool.name },
        });
      }
    }
  }

  return out;
}

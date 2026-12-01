import { mkdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

export type AgentIdentityAction = "own" | "approve";

export type StoredAgentIdentity = {
  owner: string;
  approved: boolean;
};

export type AgentIdentityServer = {
  name: string;
  configPath: string;
  severity: string;
  riskFlags: string[];
};

export type AgentIdentityRow = {
  name: string;
  configPath: string;
  risk: string;
  owner: string;
  approval: "unassigned" | "owned" | "approved";
  needsApproval: boolean;
};

const AGENT_TIERS = new Set(["security_pro", "team_security", "enterprise"]);

export function hasAgentIdentityPlan(tier: string | null | undefined) {
  return AGENT_TIERS.has(String(tier ?? "").toLowerCase());
}

export function agentIdentityKey(name: string, configPath: string) {
  return `${name}\n${configPath}`;
}

export function parseAgentIdentityRequest(input: unknown) {
  if (!input || typeof input !== "object") {
    return null;
  }
  const record = input as { name?: unknown; configPath?: unknown; action?: unknown };
  if (typeof record.name !== "string" || typeof record.configPath !== "string") {
    return null;
  }
  const name = record.name.trim();
  const configPath = record.configPath.trim();
  if (!name || !configPath || name.length > 160 || configPath.length > 300) {
    return null;
  }
  if (name.includes("\n") || configPath.includes("\n") || configPath.split(/[\\/]/).includes("..")) {
    return null;
  }
  if (record.action !== "own" && record.action !== "approve") {
    return null;
  }
  return { name, configPath, action: record.action };
}

export function readStoredAgentIdentity(value: unknown) {
  const stored: Record<string, StoredAgentIdentity> = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return stored;
  }
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (!item || typeof item !== "object") {
      continue;
    }
    const record = item as { owner?: unknown; approved?: unknown };
    if (typeof record.owner !== "string" || !record.owner.trim()) {
      continue;
    }
    stored[key] = {
      owner: record.owner.trim().slice(0, 160),
      approved: record.approved === true,
    };
  }
  return stored;
}

export function nextAgentIdentity(
  current: Record<string, StoredAgentIdentity>,
  request: { name: string; configPath: string; action: AgentIdentityAction },
  owner: string,
) {
  const key = agentIdentityKey(request.name, request.configPath);
  const previous = current[key];
  return {
    ...current,
    [key]: {
      owner: owner.trim().slice(0, 160) || previous?.owner || "This account",
      approved: request.action === "approve" || previous?.approved === true,
    },
  };
}

export function buildAgentRegistry(
  servers: AgentIdentityServer[],
  stored: Record<string, StoredAgentIdentity>,
) {
  return servers.map((server): AgentIdentityRow => {
    const saved = stored[agentIdentityKey(server.name, server.configPath)];
    const needsApproval = server.severity === "high" || server.severity === "critical";
    const approval = saved?.approved ? "approved" : saved?.owner ? "owned" : "unassigned";
    return {
      name: server.name,
      configPath: server.configPath,
      risk: server.riskFlags[0] ?? server.severity,
      owner: saved?.owner ?? "Unassigned",
      approval,
      needsApproval,
    };
  });
}

export function defaultAgentIdentityDir(home = os.homedir()) {
  return path.join(home, ".drylake", "agent-id");
}

export function writeAgentIdentityRecord(dir: string, workspaceHash: string, rows: AgentIdentityRow[]) {
  const safeHash = workspaceHash.replace(/[^a-f0-9]/gi, "").slice(0, 64) || "workspace";
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${safeHash}.json`);
  const body = {
    version: 1,
    savedAt: new Date().toISOString(),
    agents: rows.map((row) => ({
      name: row.name,
      configPath: row.configPath,
      risk: row.risk,
      owner: row.owner,
      approval: row.approval,
    })),
  };
  writeFileSync(file, JSON.stringify(body, null, 2), { mode: 0o600 });
  return file;
}

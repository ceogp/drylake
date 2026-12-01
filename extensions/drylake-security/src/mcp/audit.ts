import os from "node:os";

import { type Finding, type Severity, looksLikeRealSecret, redactValue } from "../core/findings";
import { isKnownTokenFormat, redactInlineSecrets } from "../review/analyze";

function isSecretValue(v: string) {
  return isKnownTokenFormat(v) || looksLikeRealSecret(v);
}
import type { McpServerConfig } from "./configs";

export type ServerRisk = {
  pinned: boolean | "n/a";
  packageRef?: string;
  capabilities: string[];
  flags: string[];
  severity: Severity;
};

const RUNNERS = new Set(["npx", "npx.cmd", "bunx", "pnpx", "uvx", "pipx", "dlx"]);
const SECRETY_KEY = /key|token|secret|password|passwd|pat\b|auth|credential|cookie|session/i;
const LOCAL_HOST = /^(?:localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|\[::1\]|::1|host\.docker\.internal)$/i;

function base(cmd: string) {
  return cmd.split(/[\\/]/).pop()!.toLowerCase();
}

/** First non-flag argument after a package runner, e.g. `npx -y @scope/pkg@1.2.3`. */
export function packageReference(server: McpServerConfig): { runner: string; ref: string } | null {
  if (!server.command) return null;
  const cmd = base(server.command);
  let args = server.args;
  if (cmd === "pnpm" || cmd === "yarn" || cmd === "bun") {
    const i = args.findIndex((a) => a === "dlx" || a === "x");
    if (i < 0) return null;
    args = args.slice(i + 1);
  } else if (cmd === "pipx") {
    const i = args.indexOf("run");
    if (i < 0) return null;
    args = args.slice(i + 1);
  } else if (cmd === "uv") {
    const i = args.findIndex((a) => a === "tool" || a === "run");
    if (i < 0) return null;
    args = args.slice(i + 1).filter((a) => a !== "run");
  } else if (!RUNNERS.has(cmd)) {
    return null;
  }
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--from" || a === "--package" || a === "-p") return { runner: cmd, ref: args[i + 1] ?? "" };
    if (a.startsWith("-")) continue;
    return { runner: cmd, ref: a };
  }
  return null;
}

export function isPinnedRef(ref: string): boolean {
  if (/@latest$|@next$|@beta$|@canary$/i.test(ref)) return false;
  if (/^git\+|^https?:/.test(ref)) return /#[0-9a-f]{7,40}$/i.test(ref) || /@[0-9a-f]{40}$/i.test(ref);
  if (/==\s*\d/.test(ref)) return true; // python pkg==1.2.3
  // npm: name@1.2.3 or @scope/name@1.2.3 (not a range)
  const at = ref.lastIndexOf("@");
  if (at > 0) {
    const version = ref.slice(at + 1);
    return /^\d+\.\d+\.\d+([-+][\w.]+)?$/.test(version);
  }
  return false;
}

function dockerImage(server: McpServerConfig): string | null {
  if (!server.command || !/^(docker|podman)(\.exe)?$/i.test(base(server.command))) return null;
  const runIdx = server.args.indexOf("run");
  if (runIdx < 0) return null;
  const valueFlags = new Set(["-e", "--env", "-v", "--volume", "--name", "--network", "-p", "--publish", "-u", "--user", "-w", "--workdir", "--mount", "--entrypoint", "--platform", "--env-file"]);
  for (let i = runIdx + 1; i < server.args.length; i++) {
    const a = server.args[i];
    if (valueFlags.has(a)) { i++; continue; }
    if (a.startsWith("-")) continue;
    return a;
  }
  return null;
}

export function inferCapabilities(server: McpServerConfig): string[] {
  const text = `${server.name} ${server.command ?? ""} ${server.args.join(" ")} ${server.url ?? ""}`.toLowerCase();
  const caps = new Set<string>();
  if (/filesystem|file-?system|\bfs\b|files|desktop-commander/.test(text)) caps.add("files");
  if (/shell|terminal|exec|command|desktop-commander|bash|powershell|computer-use|run-?code/.test(text)) caps.add("shell");
  if (/fetch|browser|puppeteer|playwright|http|web|scrap|search|tavily|brave|firecrawl/.test(text) || server.transport !== "stdio") caps.add("network");
  if (/github|gitlab|git\b|bitbucket/.test(text)) caps.add("source control");
  if (/postgres|mysql|sqlite|mongo|redis|supabase|database|\bdb\b|bigquery|snowflake|neon/.test(text)) caps.add("database");
  if (/aws|gcp|azure|cloudflare|vercel|kubernetes|k8s|terraform|docker|heroku|fly\.io|render/.test(text)) caps.add("cloud / deploy");
  if (/slack|gmail|email|discord|teams|telegram|twilio/.test(text)) caps.add("messaging");
  if (/stripe|payment|billing|paypal/.test(text)) caps.add("payments");
  return [...caps];
}

function home() {
  return os.homedir().toLowerCase();
}

function isBroadPath(arg: string): boolean {
  const a = arg.replace(/["']/g, "").replace(/[\\/]+$/, "");
  if (a === "" || a === "/" || /^[a-z]:$/i.test(a)) return true;
  if (a === "~" || a === "$HOME" || a === "%USERPROFILE%" || a === "${env:HOME}" || a === "${userHome}") return true;
  if (a.toLowerCase() === home()) return true;
  if (/^\/(?:home|Users)\/[^/]+$/.test(a) || /^[a-z]:[\\/]users[\\/][^\\/]+$/i.test(a)) return true;
  return false;
}

function finding(server: McpServerConfig, ruleId: string, severity: Severity, title: string, message: string, fix: string, evidence?: string, extra?: Finding["meta"]): Finding {
  return {
    id: `${ruleId}@${server.key}`,
    tab: "mcp",
    ruleId,
    title,
    severity,
    category: "MCP config",
    message,
    fix,
    evidence,
    file: server.configPath,
    absPath: server.configPath,
    fixable: true,
    meta: { server: server.name, client: server.client, serverKey: server.key, ...extra },
  };
}

/** Static risk checks that only need the config, never the running server. */
export function auditServer(server: McpServerConfig): { findings: Finding[]; risk: ServerRisk } {
  const findings: Finding[] = [];
  const caps = inferCapabilities(server);
  const pkg = packageReference(server);
  const image = dockerImage(server);
  let pinned: ServerRisk["pinned"] = "n/a";
  let packageRef: string | undefined;

  if (pkg) {
    packageRef = pkg.ref;
    pinned = isPinnedRef(pkg.ref);
    if (!pinned) {
      findings.push(finding(server, "mcp.unpinned-package", "medium", "Server package is not pinned",
        `\`${pkg.runner} ${pkg.ref}\` downloads whatever version is newest at launch. A compromised release runs on your machine with no review.`,
        `Pin an exact version, e.g. \`${pkg.ref.replace(/@(latest|next|beta|canary)$/i, "")}@1.2.3\` (npm) or \`pkg==1.2.3\` (Python).`,
        `${server.command} ${server.args.join(" ")}`.trim()));
    }
  } else if (image) {
    packageRef = image;
    pinned = /@sha256:[0-9a-f]{64}$/i.test(image) || (/:[^:/]+$/.test(image) && !/:latest$/i.test(image));
    if (!pinned) {
      findings.push(finding(server, "mcp.unpinned-image", "medium", "Server image is not pinned",
        `Docker image \`${image}\` has no fixed tag, so it can change between runs.`,
        "Pin a version tag, ideally with an @sha256 digest.", image));
    }
  }

  // Plaintext credentials in env / headers / url / args.
  for (const [k, v] of Object.entries(server.env)) {
    if ((SECRETY_KEY.test(k) && isSecretValue(v)) || isKnownTokenFormat(v)) {
      findings.push(finding(server, "mcp.plaintext-env-secret", "high", "API key written in plain text",
        `\`${k}\` holds a literal value in ${server.client}'s config. Config files get synced, shared in screenshots, and read by other tools and agents.`,
        server.client === "VS Code"
          ? `Use an input variable: "${k}": "\${input:${k.toLowerCase()}}" so VS Code stores it in the OS keychain.`
          : `Reference an environment variable (e.g. "\${${k}}" where supported), or Seal it with DryLake.`,
        `${k} = ${redactValue(v)}`, { secretName: k }));
    }
  }
  for (const [k, v] of Object.entries(server.headers)) {
    const value = v.replace(/^(Bearer|Basic|Token)\s+/i, "");
    if (isSecretValue(value)) {
      findings.push(finding(server, "mcp.plaintext-header-secret", "high", "Auth header written in plain text",
        `Header \`${k}\` contains a literal credential.`,
        "Move the token to an environment variable or an input/secret reference.",
        `${k}: ${redactValue(v)}`, { secretName: k }));
    }
  }
  if (server.url && /[?&](?:key|api_?key|token|access_token|secret|auth|sig)=([^&#]+)/i.test(server.url)) {
    findings.push(finding(server, "mcp.secret-in-url", "high", "Credential inside the server URL",
      "The URL carries a key in its query string. URLs end up in logs, history, and proxy records.",
      "Send the key in an Authorization header loaded from the environment.",
      redactInlineSecrets(server.url.replace(/([?&](?:key|api_?key|token|access_token|secret|auth|sig)=)[^&#]+/gi, "$1••••"))));
  }
  for (let i = 0; i < server.args.length; i++) {
    const a = server.args[i];
    const prev = server.args[i - 1] ?? "";
    const flagValue = /^--?[\w-]*(?:key|token|secret|password|auth)[\w-]*$/i.test(prev) ? a : /^--?[\w-]*(?:key|token|secret|password|auth)[\w-]*=(.+)$/i.exec(a)?.[1];
    if (flagValue && isSecretValue(flagValue)) {
      findings.push(finding(server, "mcp.secret-in-args", "high", "Credential passed as a command-line argument",
        "Arguments are visible to every process on the machine (ps, Task Manager) and in shell history.",
        "Pass it through the server's env block instead, loaded from your environment.",
        `${prev.startsWith("-") ? `${prev} ` : ""}${redactValue(flagValue)}`));
    }
  }

  // Remote transport checks.
  if (server.url) {
    let host = "";
    let protocol = "";
    try { const u = new URL(server.url); host = u.hostname; protocol = u.protocol; } catch { /* keep empty */ }
    const local = LOCAL_HOST.test(host);
    if (protocol === "http:" && !local) {
      findings.push(finding(server, "mcp.remote-plain-http", "high", "Remote server over plain HTTP",
        "Tool calls, results, and any tokens travel unencrypted.", "Use an https:// endpoint.", server.url));
    }
    const hasAuth = Object.keys(server.headers).some((h) => /authorization|api-?key|token|cookie/i.test(h)) ||
      /[?&](?:key|api_?key|token)=/i.test(server.url) || server.raw.oauth !== undefined || server.raw.auth !== undefined;
    if (!local && !hasAuth) {
      findings.push(finding(server, "mcp.remote-no-auth", "medium", "Remote server with no sign-in configured",
        "Nothing in the config authenticates this connection. Either the server is open to anyone, or it relies on OAuth your client negotiates — confirm which.",
        "Prefer servers that require OAuth or a scoped token, and check who operates the endpoint.", server.url));
    }
  }

  // Whole-disk / home-folder access.
  if (caps.includes("files")) {
    const broad = server.args.find(isBroadPath) ?? (/^(\/|[a-z]:\\?)$/i.test(String(server.raw.cwd ?? "")) ? String(server.raw.cwd) : undefined);
    if (broad !== undefined) {
      findings.push(finding(server, "mcp.broad-filesystem", "high", "File server can reach your whole disk or home folder",
        `Root \`${broad || "/"}\` includes SSH keys, cloud credentials, browser profiles, and every other project.`,
        "Limit it to the project folder (e.g. `${workspaceFolder}`).", broad || "/"));
    }
  }
  const dockerArgs = server.args.join(" ");
  if (image && /--privileged|-v\s+\/:\/|--volume\s+\/:\/|--pid[= ]host|--network[= ]host/.test(dockerArgs)) {
    findings.push(finding(server, "mcp.docker-host-access", "high", "Container gets host-level access",
      "Privileged mode, host PID/network, or mounting / gives the server the machine.",
      "Remove --privileged / host namespaces and mount only the project folder.", redactInlineSecrets(dockerArgs)));
  }
  if (server.command && /^sudo(\.exe)?$/i.test(base(server.command))) {
    findings.push(finding(server, "mcp.runs-as-root", "high", "Server launched with sudo",
      "Every tool call runs as root.", "Run the server as your normal user.", `${server.command} ${server.args.join(" ")}`));
  }

  // Tools that run without asking.
  if (server.autoApprove === "all" || server.autoApprove.length > 0) {
    const all = server.autoApprove === "all";
    const sev: Severity = all || caps.includes("shell") || caps.includes("files") ? "high" : "medium";
    findings.push(finding(server, "mcp.auto-approve", sev, all ? "Server is fully trusted (tools run without asking)" : "Some tools run without asking",
      all
        ? "The client will call every tool on this server with no confirmation. A poisoned tool description can act immediately."
        : `These tools skip confirmation: ${(server.autoApprove as string[]).join(", ")}.`,
      "Remove trust / alwaysAllow / autoApprove, or limit it to read-only tools you have reviewed.",
      all ? "trust: true" : (server.autoApprove as string[]).join(", ")));
  }

  // Dangerous combinations.
  if (caps.includes("shell") && caps.includes("network")) {
    findings.push(finding(server, "mcp.shell-plus-network", "high", "Shell access plus network access",
      "One server can both run commands and reach the internet — the full path from a prompt injection to data leaving the machine.",
      "Split these into separate servers and require approval for shell tools."));
  }

  const severities: Severity[] = ["critical", "high", "medium", "low", "info"];
  const worst = findings.reduce<Severity>((w, f) => (severities.indexOf(f.severity) < severities.indexOf(w) ? f.severity : w), "info");
  return {
    findings,
    risk: {
      pinned,
      packageRef,
      capabilities: caps,
      flags: findings.map((f) => f.title),
      severity: findings.length ? worst : "info",
    },
  };
}

/** Same server name defined differently in two places: whichever loads last wins, silently. */
export function crossServerFindings(servers: McpServerConfig[]): Finding[] {
  const byName = new Map<string, McpServerConfig[]>();
  for (const s of servers) {
    const list = byName.get(s.name.toLowerCase()) ?? [];
    list.push(s);
    byName.set(s.name.toLowerCase(), list);
  }
  const out: Finding[] = [];
  for (const [name, list] of byName) {
    const defs = new Set(list.map((s) => `${s.command ?? ""} ${s.args.join(" ")} ${s.url ?? ""}`));
    if (list.length > 1 && defs.size > 1 && new Set(list.map((s) => s.client)).size === 1) {
      out.push({
        id: `mcp.duplicate-name@${name}`,
        tab: "mcp",
        ruleId: "mcp.duplicate-name",
        title: `Two different servers named "${list[0].name}"`,
        severity: "medium",
        category: "MCP config",
        message: `${list[0].client} has ${list.length} definitions of this name that launch different things. Which one runs depends on load order.`,
        fix: "Rename or remove the duplicate so you know which server your agent talks to.",
        evidence: list.map((s) => s.configPath).join("\n"),
        file: list[0].configPath,
        absPath: list[0].configPath,
        fixable: false,
        meta: { server: list[0].name },
      });
    }
  }
  return out;
}

import os from "node:os";
import path from "node:path";

export type McpClient =
  | "VS Code" | "Cursor" | "Claude Code" | "Claude Desktop" | "Windsurf" | "Codex" | "Gemini CLI" | "Cline" | "Workspace";

export type McpServerConfig = {
  /** Stable key: client + config path + server name. */
  key: string;
  name: string;
  client: McpClient;
  configPath: string;
  /** "user" for files in $HOME, "workspace" for files in the opened folder. */
  scope: "user" | "workspace";
  transport: "stdio" | "http" | "sse";
  command?: string;
  args: string[];
  url?: string;
  env: Record<string, string>;
  headers: Record<string, string>;
  /** Tools that run without asking: alwaysAllow / autoApprove / trust:true. */
  autoApprove: string[] | "all";
  disabled: boolean;
  /** Claude Code per-project servers: the project folder they belong to. */
  projectPath?: string;
  raw: Record<string, unknown>;
};

export type ConfigLocation = { path: string; client: McpClient; scope: "user" | "workspace"; format: "json" | "toml" };

/** Every place a desktop MCP client keeps its server list. Missing files are skipped by the caller. */
export function userConfigLocations(home = os.homedir(), platform = process.platform, appData = process.env.APPDATA): ConfigLocation[] {
  const roaming = appData ?? path.join(home, "AppData", "Roaming");
  const appSupport = platform === "darwin" ? path.join(home, "Library", "Application Support") : platform === "win32" ? roaming : path.join(home, ".config");
  return [
    { path: path.join(home, ".cursor", "mcp.json"), client: "Cursor", scope: "user", format: "json" },
    { path: path.join(home, ".claude.json"), client: "Claude Code", scope: "user", format: "json" },
    { path: path.join(home, ".claude", "mcp.json"), client: "Claude Code", scope: "user", format: "json" },
    { path: path.join(appSupport, "Claude", "claude_desktop_config.json"), client: "Claude Desktop", scope: "user", format: "json" },
    { path: path.join(appSupport, "Code", "User", "mcp.json"), client: "VS Code", scope: "user", format: "json" },
    { path: path.join(appSupport, "Code", "User", "settings.json"), client: "VS Code", scope: "user", format: "json" },
    { path: path.join(appSupport, "Code - Insiders", "User", "mcp.json"), client: "VS Code", scope: "user", format: "json" },
    { path: path.join(appSupport, "Cursor", "User", "settings.json"), client: "Cursor", scope: "user", format: "json" },
    { path: path.join(home, ".codeium", "windsurf", "mcp_config.json"), client: "Windsurf", scope: "user", format: "json" },
    { path: path.join(home, ".codex", "config.toml"), client: "Codex", scope: "user", format: "toml" },
    { path: path.join(home, ".gemini", "settings.json"), client: "Gemini CLI", scope: "user", format: "json" },
    { path: path.join(appSupport, "Code", "User", "globalStorage", "saoudrizwan.claude-dev", "settings", "cline_mcp_settings.json"), client: "Cline", scope: "user", format: "json" },
  ];
}

export const WORKSPACE_CONFIG_GLOBS: Array<{ glob: string; client: McpClient; format: "json" | "toml" }> = [
  { glob: ".vscode/mcp.json", client: "VS Code", format: "json" },
  { glob: ".cursor/mcp.json", client: "Cursor", format: "json" },
  { glob: ".mcp.json", client: "Claude Code", format: "json" },
  { glob: ".gemini/settings.json", client: "Gemini CLI", format: "json" },
  { glob: ".codex/config.toml", client: "Codex", format: "toml" },
  { glob: "mcp.json", client: "Workspace", format: "json" },
];

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

function stringRecord(v: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, val] of Object.entries(asRecord(v))) {
    if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") out[k] = String(val);
  }
  return out;
}

function stringArray(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

/** JSONC: VS Code/Cursor settings and mcp.json allow comments and trailing commas. */
export function parseJsonc(text: string): unknown {
  let out = "";
  let inStr = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const n = text[i + 1];
    if (inStr) {
      out += c;
      if (c === "\\") { out += n ?? ""; i++; continue; }
      if (c === "\"") inStr = false;
      continue;
    }
    if (c === "\"") { inStr = true; out += c; continue; }
    if (c === "/" && n === "/") { while (i < text.length && text[i] !== "\n") i++; out += "\n"; continue; }
    if (c === "/" && n === "*") { i += 2; while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) i++; i++; continue; }
    out += c;
  }
  out = out.replace(/,(\s*[}\]])/g, "$1");
  return JSON.parse(out);
}

function toServer(name: string, value: unknown, loc: { client: McpClient; configPath: string; scope: "user" | "workspace" }, suffix = ""): McpServerConfig | null {
  const s = asRecord(value);
  const command = typeof s.command === "string" ? s.command : undefined;
  const url = typeof s.url === "string" ? s.url : typeof s.serverUrl === "string" ? s.serverUrl : typeof s.httpUrl === "string" ? s.httpUrl : undefined;
  if (!command && !url) return null;
  const type = String(s.type ?? s.transport ?? "").toLowerCase();
  const transport: McpServerConfig["transport"] = command ? "stdio" : type.includes("sse") ? "sse" : "http";
  let autoApprove: string[] | "all" = [...stringArray(s.alwaysAllow), ...stringArray(s.autoApprove)];
  if (s.trust === true || s.autoApprove === true || s.alwaysAllow === true) autoApprove = "all";
  return {
    key: `${loc.client}|${loc.configPath}|${name}${suffix}`,
    name,
    client: loc.client,
    configPath: loc.configPath,
    scope: loc.scope,
    transport,
    command,
    args: stringArray(s.args),
    url,
    env: stringRecord(s.env),
    headers: stringRecord(s.headers ?? s.http_headers),
    autoApprove,
    disabled: s.disabled === true || s.enabled === false,
    raw: s,
  };
}

/** Pull MCP servers out of any of the JSON shapes clients use. */
export function serversFromJson(json: unknown, loc: { client: McpClient; configPath: string; scope: "user" | "workspace" }): McpServerConfig[] {
  const root = asRecord(json);
  const out: McpServerConfig[] = [];
  const add = (map: unknown, suffix = "") => {
    for (const [name, value] of Object.entries(asRecord(map))) {
      const server = toServer(name, value, loc, suffix);
      if (server) out.push(server);
    }
  };
  add(root.mcpServers);
  add(root.servers); // VS Code .vscode/mcp.json
  add(asRecord(root.mcp).servers); // VS Code settings.json "mcp": { servers }
  add(root["mcp.servers"]);
  // Claude Code ~/.claude.json keeps per-project servers.
  for (const [projectPath, project] of Object.entries(asRecord(root.projects))) {
    const p = asRecord(project);
    for (const [name, value] of Object.entries(asRecord(p.mcpServers))) {
      const server = toServer(name, value, loc, ` (${projectPath})`);
      if (server) {
        server.projectPath = projectPath;
        out.push(server);
      }
    }
  }
  return out;
}

/** Minimal TOML reader for Codex: [mcp_servers.name] tables with command/args/env/url. */
export function serversFromCodexToml(text: string, loc: { client: McpClient; configPath: string; scope: "user" | "workspace" }): McpServerConfig[] {
  const tables = parseSimpleToml(text);
  const out: McpServerConfig[] = [];
  for (const [table, values] of Object.entries(tables)) {
    const m = /^mcp_servers\.("?)([^".]+)\1$/.exec(table);
    if (!m) continue;
    const envTable = tables[`${table}.env`] ?? {};
    const merged: Record<string, unknown> = { ...values, env: { ...asRecord(values.env), ...envTable } };
    const server = toServer(m[2], merged, loc);
    if (server) out.push(server);
  }
  return out;
}

/** Good enough for Codex config: key = "string" | number | bool | ["array"] | { inline = "table" }. */
export function parseSimpleToml(text: string): Record<string, Record<string, unknown>> {
  const tables: Record<string, Record<string, unknown>> = { "": {} };
  let current = "";
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/\s+#.*$/, "").trim();
    if (!line || line.startsWith("#")) continue;
    const header = /^\[\s*([^\]]+?)\s*\]$/.exec(line);
    if (header) {
      current = header[1].replace(/\s*\.\s*/g, ".");
      tables[current] ??= {};
      continue;
    }
    const kv = /^("?)([A-Za-z0-9_.-]+)\1\s*=\s*(.+)$/.exec(line);
    if (!kv) continue;
    tables[current][kv[2]] = parseTomlValue(kv[3].trim());
  }
  return tables;
}

function parseTomlValue(v: string): unknown {
  if (/^".*"$/.test(v) || /^'.*'$/.test(v)) return v.slice(1, -1);
  if (v === "true") return true;
  if (v === "false") return false;
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  if (v.startsWith("[")) {
    try { return JSON.parse(v.replace(/'/g, "\"").replace(/,\s*]/, "]")); } catch { return []; }
  }
  if (v.startsWith("{")) {
    const obj: Record<string, unknown> = {};
    for (const part of v.slice(1, -1).split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/)) {
      const m = /^\s*("?)([^"=\s]+)\1\s*=\s*(.+?)\s*$/.exec(part);
      if (m) obj[m[2]] = parseTomlValue(m[3]);
    }
    return obj;
  }
  return v;
}

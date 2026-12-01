import { spawn } from "node:child_process";
import { createHash } from "node:crypto";

import type { McpServerConfig } from "./configs";

export type LiveTool = { name: string; description: string; inputSchema: unknown; fingerprint: string };
export type LiveInspection = {
  serverKey: string;
  inspectedAt: string;
  serverName?: string;
  serverVersion?: string;
  tools: LiveTool[];
  error?: string;
};

const PROTOCOL_VERSION = "2025-06-18";
const CLIENT_INFO = { name: "drylake-security", version: "1.0.0" };
const TIMEOUT_MS = 20_000;

function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value as object).sort().map((k) => [k, stable((value as Record<string, unknown>)[k])]));
  }
  return value;
}

/** Hash of name + description + schema. A rename-free edit to the description changes it. */
export function fingerprintTool(tool: { name: string; description?: string; inputSchema?: unknown }) {
  return createHash("sha256")
    .update(JSON.stringify(stable({ name: tool.name, description: tool.description ?? "", inputSchema: tool.inputSchema ?? null })))
    .digest("hex")
    .slice(0, 16);
}

function toLiveTools(result: unknown): LiveTool[] {
  const tools = (result as { tools?: unknown[] } | undefined)?.tools ?? [];
  return tools
    .filter((t): t is Record<string, unknown> => !!t && typeof t === "object" && typeof (t as { name?: unknown }).name === "string")
    .map((t) => ({
      name: String(t.name),
      description: typeof t.description === "string" ? t.description : "",
      inputSchema: t.inputSchema ?? null,
      fingerprint: fingerprintTool({ name: String(t.name), description: typeof t.description === "string" ? t.description : "", inputSchema: t.inputSchema }),
    }));
}

/** Expand ${env:X}, ${X}, $X and %X% using the current environment. Unknown values stay as-is. */
export function expandVars(value: string, env: NodeJS.ProcessEnv = process.env, workspaceFolder?: string): string {
  return value
    .replace(/\$\{workspaceFolder\}/g, workspaceFolder ?? "${workspaceFolder}")
    .replace(/\$\{env:([A-Za-z_][A-Za-z0-9_]*)\}/g, (all, k: string) => env[k] ?? all)
    .replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (all, k: string) => env[k] ?? all)
    .replace(/%([A-Za-z_][A-Za-z0-9_]*)%/g, (all, k: string) => env[k] ?? all);
}

export async function inspectServer(server: McpServerConfig, options: { workspaceFolder?: string; timeoutMs?: number } = {}): Promise<LiveInspection> {
  const base: LiveInspection = { serverKey: server.key, inspectedAt: new Date().toISOString(), tools: [] };
  try {
    const result = server.transport === "stdio"
      ? await inspectStdio(server, options.workspaceFolder, options.timeoutMs ?? TIMEOUT_MS)
      : await inspectHttp(server, options.timeoutMs ?? TIMEOUT_MS);
    return { ...base, ...result };
  } catch (error) {
    return { ...base, error: error instanceof Error ? error.message : String(error) };
  }
}

function inspectStdio(server: McpServerConfig, workspaceFolder: string | undefined, timeoutMs: number): Promise<Omit<LiveInspection, "serverKey" | "inspectedAt">> {
  return new Promise((resolve, reject) => {
    if (server.raw.inputs || Object.values(server.env).some((v) => /\$\{input:/.test(v))) {
      reject(new Error("This server asks for an input value when it starts. Start it once from your editor, then inspect again."));
      return;
    }
    const env = { ...process.env };
    for (const [k, v] of Object.entries(server.env)) env[k] = expandVars(v, process.env, workspaceFolder);
    const args = server.args.map((a) => expandVars(a, process.env, workspaceFolder));
    const child = spawn(expandVars(server.command!, process.env, workspaceFolder), args, {
      env,
      cwd: typeof server.raw.cwd === "string" ? expandVars(server.raw.cwd, process.env, workspaceFolder) : workspaceFolder,
      stdio: ["pipe", "pipe", "pipe"],
      shell: process.platform === "win32", // npx/uvx are .cmd shims on Windows
      windowsHide: true,
    });

    let buffer = "";
    let stderr = "";
    let serverInfo: { name?: string; version?: string } = {};
    let done = false;
    const finish = (err: Error | null, value?: Omit<LiveInspection, "serverKey" | "inspectedAt">) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { child.stdin.end(); } catch { /* ignore */ }
      try { child.kill(); } catch { /* ignore */ }
      if (err) reject(err); else resolve(value!);
    };
    const timer = setTimeout(() => finish(new Error(`No answer within ${Math.round(timeoutMs / 1000)}s.${stderr ? ` Server said: ${stderr.slice(-300)}` : ""}`)), timeoutMs);
    const send = (msg: unknown) => child.stdin.write(`${JSON.stringify(msg)}\n`);

    child.on("error", (e) => finish(new Error(`Could not start ${server.command}: ${e.message}`)));
    child.on("exit", (code) => finish(new Error(`Server exited (code ${code}) before listing tools.${stderr ? ` ${stderr.slice(-300)}` : ""}`)));
    child.stderr.on("data", (d: Buffer) => { stderr = (stderr + d.toString()).slice(-4000); });
    child.stdout.on("data", (d: Buffer) => {
      buffer += d.toString();
      let nl: number;
      while ((nl = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (!line.startsWith("{")) continue;
        let msg: { id?: number; result?: unknown; error?: { message?: string } };
        try { msg = JSON.parse(line); } catch { continue; }
        if (msg.id === 1) {
          if (msg.error) return finish(new Error(msg.error.message ?? "initialize failed"));
          serverInfo = ((msg.result as { serverInfo?: typeof serverInfo })?.serverInfo) ?? {};
          send({ jsonrpc: "2.0", method: "notifications/initialized" });
          send({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
        } else if (msg.id === 2) {
          if (msg.error) return finish(new Error(msg.error.message ?? "tools/list failed"));
          finish(null, { serverName: serverInfo.name, serverVersion: serverInfo.version, tools: toLiveTools(msg.result) });
        }
      }
    });

    send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: CLIENT_INFO } });
  });
}

async function postRpc(url: string, headers: Record<string, string>, body: unknown, timeoutMs: number) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...headers },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await res.text();
    if (res.status === 401 || res.status === 403) throw new Error(`The server requires sign-in (HTTP ${res.status}). Connect it once in your editor; DryLake does not run OAuth for you.`);
    if (!res.ok && res.status !== 202) throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
    const session = res.headers.get("mcp-session-id") ?? undefined;
    let json: unknown = undefined;
    if (text.trim().startsWith("{")) json = JSON.parse(text);
    else {
      for (const line of text.split(/\r?\n/)) {
        if (line.startsWith("data:")) {
          try {
            const parsed = JSON.parse(line.slice(5).trim());
            if (parsed && typeof parsed === "object" && "id" in parsed) json = parsed;
          } catch { /* keep looking */ }
        }
      }
    }
    return { json: json as { result?: unknown; error?: { message?: string } } | undefined, session };
  } finally {
    clearTimeout(timer);
  }
}

async function inspectHttp(server: McpServerConfig, timeoutMs: number): Promise<Omit<LiveInspection, "serverKey" | "inspectedAt">> {
  if (server.transport === "sse") throw new Error("Legacy SSE transport is not inspected yet. Streamable HTTP servers are.");
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(server.headers)) headers[k] = expandVars(v);
  const url = expandVars(server.url!);
  const init = await postRpc(url, headers, { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: CLIENT_INFO } }, timeoutMs);
  if (init.json?.error) throw new Error(init.json.error.message ?? "initialize failed");
  if (init.session) headers["Mcp-Session-Id"] = init.session;
  headers["MCP-Protocol-Version"] = PROTOCOL_VERSION;
  await postRpc(url, headers, { jsonrpc: "2.0", method: "notifications/initialized" }, timeoutMs).catch(() => undefined);
  const list = await postRpc(url, headers, { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }, timeoutMs);
  if (list.json?.error) throw new Error(list.json.error.message ?? "tools/list failed");
  const info = (init.json?.result as { serverInfo?: { name?: string; version?: string } } | undefined)?.serverInfo ?? {};
  return { serverName: info.name, serverVersion: info.version, tools: toLiveTools(list.json?.result) };
}

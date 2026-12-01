import { readFile } from "node:fs/promises";
import * as vscode from "vscode";

import type { Finding } from "../core/findings";
import type { McpResult, McpServerView, Store } from "../core/store";
import { auditServer, crossServerFindings } from "./audit";
import { type ConfigLocation, type McpServerConfig, WORKSPACE_CONFIG_GLOBS, parseJsonc, serversFromCodexToml, serversFromJson, userConfigLocations } from "./configs";
import { liveToolFindings } from "./pins";

async function readMaybe(path: string): Promise<string | undefined> {
  try {
    const text = await readFile(path, "utf8");
    return text.length > 2 * 1024 * 1024 ? undefined : text;
  } catch {
    return undefined;
  }
}

function lineOfServer(text: string, name: string): number | undefined {
  const idx = text.indexOf(`"${name}"`);
  const tomlIdx = idx < 0 ? text.indexOf(`[mcp_servers.${name}]`) : idx;
  if (tomlIdx < 0) return undefined;
  return text.slice(0, tomlIdx).split("\n").length;
}

export async function discoverServers(): Promise<{ servers: McpServerConfig[]; configsRead: string[]; texts: Map<string, string> }> {
  const locations: ConfigLocation[] = [...userConfigLocations()];
  for (const folder of vscode.workspace.workspaceFolders ?? []) {
    for (const g of WORKSPACE_CONFIG_GLOBS) {
      const found = await vscode.workspace.findFiles(new vscode.RelativePattern(folder, g.glob), "**/node_modules/**", 5);
      for (const uri of found) locations.push({ path: uri.fsPath, client: g.client, scope: "workspace", format: g.format });
    }
  }

  const servers: McpServerConfig[] = [];
  const configsRead: string[] = [];
  const texts = new Map<string, string>();
  const seenPaths = new Set<string>();
  for (const loc of locations) {
    const key = loc.path.toLowerCase();
    if (seenPaths.has(key)) continue;
    seenPaths.add(key);
    const text = await readMaybe(loc.path);
    if (text === undefined) continue;
    try {
      const parsed = loc.format === "toml"
        ? serversFromCodexToml(text, { client: loc.client, configPath: loc.path, scope: loc.scope })
        : serversFromJson(parseJsonc(text), { client: loc.client, configPath: loc.path, scope: loc.scope });
      configsRead.push(loc.path);
      texts.set(loc.path, text);
      servers.push(...parsed);
    } catch {
      // Not JSON/TOML we understand; skip quietly.
    }
  }
  return { servers, configsRead, texts };
}

export async function scanMcp(store: Store): Promise<McpResult> {
  const { servers, configsRead, texts } = await discoverServers();
  const views: McpServerView[] = [];
  const findings: Finding[] = [];
  for (const server of servers) {
    const { findings: f, risk } = auditServer(server);
    const text = texts.get(server.configPath);
    const line = text ? lineOfServer(text, server.name) : undefined;
    for (const x of f) {
      x.line = x.line ?? line;
      if (server.disabled) x.message = `${x.message} (Server is currently disabled.)`;
    }
    findings.push(...f);
    views.push({ config: server, risk });
  }
  findings.push(...crossServerFindings(servers));
  findings.push(...liveFindings(servers, store));
  return { scannedAt: new Date().toISOString(), servers: views, findings, configsRead };
}

export function liveFindings(servers: McpServerConfig[], store: Store): Finding[] {
  const pins = store.pins;
  const inspected = servers.filter((s) => store.live[s.key] && !store.live[s.key].error).map((s) => ({ server: s, inspection: store.live[s.key] }));
  return inspected.flatMap(({ server, inspection }) => liveToolFindings(server, inspection, pins[server.key], inspected));
}

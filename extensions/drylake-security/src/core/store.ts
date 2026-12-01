import * as vscode from "vscode";

import type { Finding, TabId } from "./findings";
import type { McpServerConfig } from "../mcp/configs";
import type { ServerRisk } from "../mcp/audit";
import type { LiveInspection } from "../mcp/live";
import type { PinRecord } from "../mcp/pins";

export type CodeResult = { scannedAt: string; scope: "workspace" | "changes" | "file"; filesScanned: number; findings: Finding[]; truncated: boolean; raw?: Finding[]; files?: string[] };
export type McpServerView = { config: McpServerConfig; risk: ServerRisk };
export type McpResult = { scannedAt: string; servers: McpServerView[]; findings: Finding[]; configsRead: string[]; raw?: Finding[] };
export type AgentExtra = {
  categoryScores?: Record<string, number>;
  secrets: Array<{ name: string; path: string; line?: number; type: string; severity: string }>;
  extensions: Array<{ id: string; name: string; access: string; flags: string[] }>;
  deploy: { deployment: string[]; ci: string[]; iac: string[]; credentialFiles: string[] };
  map?: { nodes: Array<{ id: string; type: string; label: string; severity: string }>; edges: Array<{ from: string; to: string; label: string; severity: string }> };
  agents: Array<{ name: string; config: string; status: "ok" | "risky" | "not found" }>;
  instructionFiles: number;
};
export type AgentResult = { scannedAt: string; findings: Finding[]; extra: AgentExtra; raw?: Finding[] };

const IGNORE_KEY = "drylake.ignored";
const PINS_KEY = "drylake.mcpPins";
const LIVE_KEY = "drylake.mcpLive";

export class Store implements vscode.Disposable {
  private readonly emitter = new vscode.EventEmitter<TabId | "all">();
  readonly onDidChange = this.emitter.event;

  code?: CodeResult;
  mcp?: McpResult;
  agent?: AgentResult;
  busy: Record<TabId, boolean> = { code: false, mcp: false, agent: false };
  /** Live tool lists, by server key. Kept across sessions so a rug pull is caught next time. */
  live: Record<string, LiveInspection>;

  constructor(private readonly context: vscode.ExtensionContext) {
    this.live = context.globalState.get<Record<string, LiveInspection>>(LIVE_KEY) ?? {};
  }

  changed(tab: TabId | "all" = "all") {
    this.emitter.fire(tab);
  }

  setBusy(tab: TabId, busy: boolean) {
    this.busy[tab] = busy;
    this.changed(tab);
  }

  get ignored(): Set<string> {
    return new Set(this.context.workspaceState.get<string[]>(IGNORE_KEY) ?? []);
  }

  async ignore(id: string) {
    const set = this.ignored;
    set.add(id);
    await this.context.workspaceState.update(IGNORE_KEY, [...set]);
    this.changed("all");
  }

  async clearIgnored() {
    await this.context.workspaceState.update(IGNORE_KEY, []);
    this.changed("all");
  }

  visible(findings: Finding[] | undefined): Finding[] {
    const ignored = this.ignored;
    return (findings ?? []).filter((f) => !ignored.has(f.id));
  }

  get pins(): Record<string, PinRecord> {
    return this.context.globalState.get<Record<string, PinRecord>>(PINS_KEY) ?? {};
  }

  async setPin(pin: PinRecord) {
    await this.context.globalState.update(PINS_KEY, { ...this.pins, [pin.serverKey]: pin });
    this.changed("mcp");
  }

  async setLive(inspection: LiveInspection) {
    this.live = { ...this.live, [inspection.serverKey]: inspection };
    await this.context.globalState.update(LIVE_KEY, this.live);
    this.changed("mcp");
  }

  allFindings(): Finding[] {
    return [...this.visible(this.code?.findings), ...this.visible(this.mcp?.findings), ...this.visible(this.agent?.findings)];
  }

  findById(id: string): Finding | undefined {
    for (const r of [this.code, this.mcp, this.agent]) {
      const hit = (r?.findings ?? []).find((f) => f.id === id) ?? (r?.raw ?? []).find((f) => f.id === id);
      if (hit) return hit;
    }
    return undefined;
  }

  dispose() {
    this.emitter.dispose();
  }
}

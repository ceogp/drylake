import { existsSync, watch, type FSWatcher } from "node:fs";
import os from "node:os";
import path from "node:path";
import * as vscode from "vscode";

import type { AccountService } from "../core/account";
import type { Finding } from "../core/findings";
import type { Store } from "../core/store";
import { loadContext } from "../fix/context";
import { type ProposalProvider, reviewAndApply } from "../fix/cloud";
import type { LearningService } from "../learn/host";
import { fingerprint } from "../learn/engine";
import { TRIAGE_SYSTEM, chat, isLocalEndpoint, parseTriage, triagePrompt } from "./llm";

export type InboxItem = {
  id: string;
  findingId: string;
  fingerprint: string;
  title: string;
  severity: string;
  file?: string;
  line?: number;
  verdict: "real" | "false_positive" | "unsure";
  confidence: number;
  reason: string;
  hasFix: boolean;
  replacement?: string;
  at: string;
};

type Scans = {
  code: (scope: "workspace" | "changes" | "file") => Promise<void>;
  mcp: () => Promise<void>;
  agent: () => Promise<void>;
};

const cfg = () => vscode.workspace.getConfiguration("drylake");

/**
 * The always-on DryLake agent. Registered users only. Watches files and agent/MCP configs, re-scans,
 * and (with a local model) triages each new finding and drafts a fix. Nothing is applied without the user.
 */
export class Autopilot implements vscode.Disposable {
  inbox: InboxItem[];
  running = false;
  lastRun?: string;
  lastError?: string;
  modelReachable?: boolean;
  private timer?: ReturnType<typeof setInterval>;
  private watchers: Array<{ dispose(): void }> = [];
  private debounce?: ReturnType<typeof setTimeout>;
  private readonly triaged = new Set<string>();
  private readonly emitter = new vscode.EventEmitter<void>();
  readonly onDidChange = this.emitter.event;

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly account: AccountService,
    private readonly store: Store,
    private readonly learning: LearningService,
    private readonly proposals: ProposalProvider,
    private readonly scans: Scans,
  ) {
    this.inbox = context.globalState.get<InboxItem[]>("drylake.agentInbox") ?? [];
    for (const i of this.inbox) this.triaged.add(i.fingerprint);
  }

  get enabled() {
    return cfg().get<boolean>("agent.enabled", false);
  }

  get llm() {
    return { baseUrl: cfg().get<string>("agent.llm.baseUrl", "http://127.0.0.1:11434/v1"), model: cfg().get<string>("agent.llm.model", "hermes3") };
  }

  get active() {
    return this.enabled && this.account.signedIn;
  }

  private changed() {
    void this.context.globalState.update("drylake.agentInbox", this.inbox.slice(-100));
    this.emitter.fire();
  }

  /** (Re)start according to settings and sign-in state. */
  sync() {
    this.stop();
    if (!this.active) {
      this.changed();
      return;
    }
    const minutes = Math.max(2, cfg().get<number>("agent.intervalMinutes", 15));
    this.timer = setInterval(() => void this.cycle("interval"), minutes * 60_000);

    const ws = vscode.workspace.createFileSystemWatcher("**/{mcp.json,.mcp.json,settings.json,settings.local.json,CLAUDE.md,AGENTS.md,GEMINI.md,*.mdc,.cursorrules,SKILL.md,config.toml}");
    const onCfg = () => this.schedule("config");
    ws.onDidChange(onCfg);
    ws.onDidCreate(onCfg);
    this.watchers.push(ws);
    const home = os.homedir();
    for (const p of [path.join(home, ".claude", "settings.json"), path.join(home, ".claude.json"), path.join(home, ".cursor", "mcp.json"), path.join(home, ".codex", "config.toml"), path.join(home, ".codeium", "windsurf", "mcp_config.json")]) {
      if (!existsSync(p)) continue;
      try {
        const w: FSWatcher = watch(p, () => this.schedule("config"));
        this.watchers.push({ dispose: () => w.close() });
      } catch {
        /* not watchable */
      }
    }
    this.changed();
    void this.cycle("start");
  }

  private schedule(reason: "config" | "save") {
    if (!this.active) return;
    clearTimeout(this.debounce);
    this.debounce = setTimeout(() => void this.cycle(reason), 3000);
  }

  /** Called by the extension after it re-checks a saved file. */
  afterSave() {
    if (this.active) this.schedule("save");
  }

  async cycle(reason: "start" | "interval" | "config" | "save") {
    if (!this.active || this.running) return;
    this.running = true;
    this.lastError = undefined;
    this.changed();
    try {
      if (reason === "config" || reason === "start" || reason === "interval") {
        await this.scans.mcp();
        await this.scans.agent();
      }
      if (reason === "interval" || reason === "start") await this.scans.code("workspace");
      await this.triage();
      this.lastRun = new Date().toISOString();
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : String(error);
    } finally {
      this.running = false;
      this.changed();
    }
  }

  private candidates(): Finding[] {
    const all = [...(this.store.code?.findings ?? []), ...(this.store.mcp?.findings ?? []), ...(this.store.agent?.findings ?? [])] as Array<Finding & { learn?: { status: string } }>;
    return all.filter((f) => f.fixable && f.learn && f.learn.status !== "recurring" && !this.triaged.has(fingerprint(f)));
  }

  private async triage() {
    const { baseUrl, model } = this.llm;
    const max = Math.max(1, cfg().get<number>("agent.maxTriagePerRun", 5));
    // Checked every run (not only when there is work) so a misconfigured endpoint is always visible.
    if (!isLocalEndpoint(baseUrl)) {
      this.lastError = "The agent only sends code to a model on this machine or your private network. Set drylake.agent.llm.baseUrl to a local endpoint (Ollama, LM Studio, llama.cpp).";
      this.modelReachable = false;
      return;
    }
    const queue = this.candidates().slice(0, max);
    if (!queue.length) return;
    let criticalReal = 0;
    for (const f of queue) {
      const fp = fingerprint(f);
      this.triaged.add(fp);
      const ctx = await loadContext(f, 10);
      let text: string;
      try {
        text = await chat({ baseUrl, model, timeoutMs: 180_000 }, [
          { role: "system", content: TRIAGE_SYSTEM },
          { role: "user", content: triagePrompt(f, ctx ? { startLine: ctx.startLine, code: ctx.code } : undefined, this.learning.examples(f.ruleId)) },
        ]);
        this.modelReachable = true;
      } catch (error) {
        this.modelReachable = false;
        this.triaged.delete(fp);
        this.lastError = `Local model not reachable at ${baseUrl} (${error instanceof Error ? error.message : error}). The agent keeps watching and scanning without AI triage.`;
        return;
      }
      const t = parseTriage(text);
      if (!t) continue;
      this.inbox.push({
        id: `${fp}-${Date.now()}`,
        findingId: f.id,
        fingerprint: fp,
        title: f.title,
        severity: f.severity,
        file: f.file,
        line: f.line,
        verdict: t.verdict,
        confidence: t.confidence,
        reason: t.reason,
        hasFix: Boolean(t.replacement && ctx),
        replacement: t.replacement,
        at: new Date().toISOString(),
      });
      if (t.verdict === "real" && (f.severity === "critical" || f.severity === "high")) criticalReal++;
      this.changed();
    }
    if (criticalReal) {
      void vscode.window.showWarningMessage(`DryLake agent: ${criticalReal} new high-risk issue${criticalReal > 1 ? "s" : ""} confirmed — fix drafted.`, "Open inbox").then((c) => c && vscode.commands.executeCommand("drylake.openDashboard"));
    }
  }

  private take(id: string) {
    const item = this.inbox.find((i) => i.id === id);
    const finding = item && this.store.findById(item.findingId);
    return { item, finding };
  }

  async apply(id: string, opts: { autoApplyAfterMs?: number } = {}) {
    const { item, finding } = this.take(id);
    if (!item || !finding || !item.replacement) return "failed" as const;
    const ctx = await loadContext(finding, 10);
    if (!ctx) return "failed" as const;
    const outcome = await reviewAndApply(finding, ctx, { summary: item.reason, explanation: `Drafted by your local model (${this.llm.model}). Confidence ${Math.round(item.confidence * 100)}%.`, replacement: item.replacement, confidence: item.confidence >= 0.75 ? "high" : "medium" }, this.proposals, opts, "DryLake agent");
    if (outcome === "applied") {
      this.learning.record(finding, "ai_fixed", "applied agent fix");
      this.inbox = this.inbox.filter((i) => i.id !== id);
      this.changed();
    }
    return outcome;
  }

  /** User agrees it's not a real issue: DryLake learns from it. */
  agreeFalsePositive(id: string) {
    const { item, finding } = this.take(id);
    if (!item) return undefined;
    const learned = finding ? this.learning.record(finding, "false_positive", item.reason) : undefined;
    if (finding) void this.store.ignore(finding.id);
    this.inbox = this.inbox.filter((i) => i.id !== id);
    this.changed();
    return learned;
  }

  /** User says the issue is real (agent may have been wrong): DryLake learns that too. */
  markReal(id: string) {
    const { item, finding } = this.take(id);
    if (!item) return;
    if (finding) this.learning.record(finding, "confirmed", "user confirmed real");
    this.inbox = this.inbox.filter((i) => i.id !== id);
    this.changed();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    clearTimeout(this.debounce);
    for (const w of this.watchers) w.dispose();
    this.watchers = [];
  }

  dispose() {
    this.stop();
    this.emitter.dispose();
  }
}

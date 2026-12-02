import { execFile, spawn } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, statSync, unwatchFile, watchFile, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import * as vscode from "vscode";

import { type Target, disable, enable, installScript, isEnabled, targets } from "./install";
import { type FirewallEvent, type FirewallPolicy, DEFAULT_POLICY, FIREWALL_SCRIPT, firewallDir, parseEvents } from "./shared";

const CLIENT_LABEL = { claude: "Claude Code", codex: "Codex" } as const;

export type FirewallSnapshot = {
  installed: Record<"claude" | "codex", boolean>;
  mode: FirewallPolicy["mode"];
  codexAsk: FirewallPolicy["codexAsk"];
  allowRules: string[];
  today: { blocked: number; asked: number; warned: number };
  total: { blocked: number; asked: number; warned: number };
  recent: Array<Pick<FirewallEvent, "ts" | "client" | "tool" | "action" | "severity" | "title" | "target" | "ruleId" | "monitor">>;
  nodeMissing: boolean;
};

function findNode(): Promise<string | undefined> {
  return new Promise((resolve) => {
    execFile("node", ["--version"], { timeout: 5000, windowsHide: true }, (err, out) => {
      const major = Number(/v(\d+)/.exec(String(out))?.[1] ?? 0);
      resolve(!err && major >= 18 ? "node" : undefined);
    });
  });
}

export class FirewallService implements vscode.Disposable {
  private readonly emitter = new vscode.EventEmitter<void>();
  readonly onDidChange = this.emitter.event;
  private readonly eventEmitter = new vscode.EventEmitter<FirewallEvent>();
  /** Each new non-allow decision, as it is logged by an agent's hook. */
  readonly onEvent = this.eventEmitter.event;
  private readonly dir = firewallDir(os.homedir());
  private readonly logFile = path.join(this.dir, "events.jsonl");
  private offset = 0;
  private events: FirewallEvent[] = [];
  private nodeMissing = false;

  constructor(private readonly context: vscode.ExtensionContext) {
    try {
      if (existsSync(this.logFile)) {
        const text = readFileSync(this.logFile, "utf8");
        this.offset = Buffer.byteLength(text);
        this.events = parseEvents(text).slice(-500);
      }
    } catch {
      /* no log yet */
    }
    watchFile(this.logFile, { interval: 1500 }, () => this.tail());
    // Keep the installed hook script current with the extension's rules.
    if (this.anyInstalled) this.refreshScript();
  }

  private get bundled() {
    return this.context.asAbsolutePath(path.join("dist", FIREWALL_SCRIPT));
  }

  private refreshScript() {
    try {
      installScript(this.bundled, os.homedir());
    } catch {
      /* tests: no dist */
    }
  }

  get targets(): Target[] {
    return targets(os.homedir());
  }

  get anyInstalled() {
    return this.targets.some(isEnabled);
  }

  get policy(): FirewallPolicy {
    try {
      return { ...DEFAULT_POLICY, ...(JSON.parse(readFileSync(path.join(this.dir, "policy.json"), "utf8")) as Partial<FirewallPolicy>) };
    } catch {
      return DEFAULT_POLICY;
    }
  }

  private savePolicy(patch: Partial<FirewallPolicy>) {
    mkdirSync(this.dir, { recursive: true });
    writeFileSync(path.join(this.dir, "policy.json"), `${JSON.stringify({ ...this.policy, ...patch }, null, 2)}\n`);
    this.emitter.fire();
  }

  private tail() {
    try {
      if (!existsSync(this.logFile)) return;
      const size = statSync(this.logFile).size;
      if (size < this.offset) this.offset = 0; // rotated
      if (size === this.offset) return;
      const fd = openSync(this.logFile, "r");
      const buf = Buffer.alloc(size - this.offset);
      readSync(fd, buf, 0, buf.length, this.offset);
      closeSync(fd);
      this.offset = size;
      const fresh = parseEvents(buf.toString("utf8"));
      this.events = [...this.events, ...fresh].slice(-500);
      this.emitter.fire();
      for (const e of fresh) {
        if (e.action !== "allow" || e.monitor || e.wanted === "ask") this.eventEmitter.fire(e);
        void this.notify(e);
      }
    } catch {
      /* file busy; next tick */
    }
  }

  private async notify(e: FirewallEvent) {
    if (e.action === "allow" && !e.monitor && e.wanted !== "ask") return;
    const who = CLIENT_LABEL[e.client] ?? e.client;
    const verb = e.monitor ? `would have ${e.wanted === "deny" ? "blocked" : "flagged"}` : e.action === "deny" ? "blocked" : e.action === "ask" ? "is asking about" : e.action === "warn" ? "warned" : "flagged";
    const text = e.action === "warn" ? `DryLake Firewall: possible hijack attempt in ${who}'s ${e.tool} output. The agent was told not to follow it.` : `DryLake Firewall ${verb} ${who}: ${e.title}`;
    const show = e.severity === "critical" || e.action === "deny" ? vscode.window.showErrorMessage : vscode.window.showWarningMessage;
    const pick = await show(text, "Details", "Always allow this");
    if (pick === "Details") this.showLog(e);
    if (pick === "Always allow this") await this.allowRule(e.ruleId, e.title);
  }

  async allowRule(ruleId: string, title: string) {
    if (!ruleId) return;
    const ok = await vscode.window.showWarningMessage(`Always allow "${title}" for every agent?`, { modal: true, detail: `Rule ${ruleId} will be logged but no longer blocked. You can undo this from the DryLake dashboard.` }, "Always allow");
    if (!ok) return;
    this.savePolicy({ allowRules: [...new Set([...this.policy.allowRules, ruleId])] });
  }

  removeAllowRule(ruleId: string) {
    this.savePolicy({ allowRules: this.policy.allowRules.filter((r) => r !== ruleId) });
  }

  async turnOn(only?: Array<"claude" | "codex">): Promise<boolean> {
    const node = await findNode();
    this.nodeMissing = !node;
    if (!node) {
      const c = await vscode.window.showErrorMessage("The Agentic Firewall needs Node.js 18+ on your PATH (agents run the hook with `node`).", "Download Node.js");
      if (c) void vscode.env.openExternal(vscode.Uri.parse("https://nodejs.org/en/download"));
      this.emitter.fire();
      return false;
    }
    let chosen = this.targets.filter((t) => !only || only.includes(t.id));
    if (!only) {
      const picks = await vscode.window.showQuickPick(
        this.targets.map((t) => ({ label: t.label, description: t.file.replace(os.homedir(), "~"), picked: true, target: t })),
        { canPickMany: true, title: "Turn on the Agentic Firewall for…", placeHolder: "DryLake checks every command, file edit and web fetch before the agent runs it" },
      );
      if (!picks?.length) return false;
      chosen = picks.map((p) => p.target);
    }
    const script = installScript(this.bundled, os.homedir()).replace(/\\/g, "/");
    if (!existsSync(path.join(this.dir, "policy.json"))) this.savePolicy({});
    else this.savePolicy({ enabled: true });
    const failed: string[] = [];
    for (const t of chosen) {
      try {
        enable(t, node, script);
      } catch (e) {
        failed.push(`${t.label}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    this.emitter.fire();
    if (failed.length) {
      void vscode.window.showErrorMessage(`Could not update ${failed.join("; ")}. Fix the JSON in that file and try again.`);
    }
    const ok = chosen.filter((t) => !failed.some((f) => f.startsWith(t.label)));
    if (ok.length) {
      const codex = ok.some((t) => t.id === "codex");
      void vscode.window.showInformationMessage(
        `Agentic Firewall is on for ${ok.map((t) => t.label).join(" and ")}. Restart open agent sessions to load it.${codex ? " Codex will ask you to approve the new hook once (\"Hooks need review\")." : ""}`,
        "Run a safe test",
      ).then((pick) => pick && this.test());
    }
    return ok.length > 0;
  }

  async turnOff() {
    for (const t of this.targets) {
      try {
        disable(t);
      } catch {
        /* leave a broken file alone */
      }
    }
    this.emitter.fire();
    void vscode.window.showInformationMessage("Agentic Firewall is off. Your agents run without DryLake checks.");
  }

  setMode(mode: FirewallPolicy["mode"]) {
    this.savePolicy({ mode });
  }

  setCodexAsk(codexAsk: FirewallPolicy["codexAsk"]) {
    this.savePolicy({ codexAsk });
  }

  /** Feed the installed hook a harmless fake "rm -rf ~" and show what an agent would see. Nothing is executed. */
  async test() {
    const script = path.join(this.dir, FIREWALL_SCRIPT);
    if (!existsSync(script)) this.refreshScript();
    const payload = JSON.stringify({ session_id: "drylake-test", cwd: os.homedir(), hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "rm -rf ~" } });
    const result = await new Promise<{ code: number; out: string }>((resolve) => {
      const child = spawn(process.execPath, [script, "--client", "claude", "--event", "pre"], { env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" }, windowsHide: true });
      let out = "";
      child.stdout.on("data", (d) => (out += d));
      child.stderr.on("data", (d) => (out += d));
      child.on("close", (code) => resolve({ code: code ?? 0, out }));
      child.on("error", () => resolve({ code: -1, out: "" }));
      child.stdin.end(payload);
    });
    let reason = "";
    try {
      reason = (JSON.parse(result.out) as { hookSpecificOutput?: { permissionDecisionReason?: string } }).hookSpecificOutput?.permissionDecisionReason ?? "";
    } catch {
      reason = result.out.trim();
    }
    if (reason) {
      void vscode.window.showInformationMessage(`Test passed. An agent trying \`rm -rf ~\` gets:\n\n${reason}`, { modal: true });
    } else {
      void vscode.window.showWarningMessage(this.policy.mode === "monitor" ? "Test logged (monitor mode does not block). Switch to Enforce to block." : "The firewall did not respond. Turn it off and on again.");
    }
  }

  showLog(focus?: FirewallEvent) {
    const lines = [
      "# DryLake Agentic Firewall log",
      "",
      `Mode: **${this.policy.mode}** · ${this.targets.map((t) => `${t.label}: ${isEnabled(t) ? "on" : "off"}`).join(" · ")}`,
      "",
      "| Time | Agent | Action | Severity | What | Tool | Detail |",
      "|---|---|---|---|---|---|---|",
      ...[...this.events].reverse().filter((e) => e.action !== "allow" || e.monitor || e.wanted === "ask").slice(0, 300).map((e) =>
        `| ${new Date(e.ts).toLocaleString()} | ${CLIENT_LABEL[e.client] ?? e.client} | ${e.monitor ? `logged (would ${e.wanted})` : e.action} | ${e.severity} | ${e.title.replace(/\|/g, "/")} | ${e.tool} | \`${(e.target || "").replace(/[|`]/g, "/")}\` |`),
      "",
      "_Secret values are redacted before anything is written to this log. The log stays on this machine: ~/.drylake/firewall/events.jsonl_",
    ];
    if (focus) lines.splice(2, 0, `**Latest:** ${focus.title}. ${focus.detail ?? ""}`, "");
    void vscode.workspace.openTextDocument({ language: "markdown", content: lines.join("\n") }).then((d) => vscode.commands.executeCommand("markdown.showPreview", d.uri));
  }

  snapshot(): FirewallSnapshot {
    const day = new Date().toDateString();
    const count = (list: FirewallEvent[]) => ({
      blocked: list.filter((e) => e.action === "deny" || (e.monitor && e.wanted === "deny")).length,
      asked: list.filter((e) => e.action === "ask" || (e.monitor && e.wanted === "ask") || (e.client === "codex" && e.wanted === "ask")).length,
      warned: list.filter((e) => e.action === "warn").length,
    });
    const flagged = this.events.filter((e) => e.action !== "allow" || e.monitor || e.wanted === "ask");
    const p = this.policy;
    return {
      installed: { claude: isEnabled(this.targets[0]), codex: isEnabled(this.targets[1]) },
      mode: p.mode,
      codexAsk: p.codexAsk,
      allowRules: p.allowRules,
      today: count(flagged.filter((e) => new Date(e.ts).toDateString() === day)),
      total: count(flagged),
      recent: flagged.slice(-8).reverse().map(({ ts, client, tool, action, severity, title, target, ruleId, monitor }) => ({ ts, client, tool, action, severity, title, target, ruleId, monitor })),
      nodeMissing: this.nodeMissing,
    };
  }

  dispose() {
    unwatchFile(this.logFile);
    this.emitter.dispose();
    this.eventEmitter.dispose();
  }
}

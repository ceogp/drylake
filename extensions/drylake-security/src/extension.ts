import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import * as vscode from "vscode";

import { Autopilot } from "./autopilot/host";
import { addDryLakeToHermesConfig, hermesConfigPath } from "./autopilot/hermes";
import { discoverLocalModels, isLocalEndpoint } from "./autopilot/llm";
import { LearningService } from "./learn/host";

import { AccountService, PLAN_LABEL } from "./core/account";
import { Api } from "./core/api";
import { type Finding, type TabId, countBySeverity, scoreFindings, sortFindings } from "./core/findings";
import { Store } from "./core/store";
import { scanAgents } from "./agent/host";
import { AuditLog } from "./enterprise/auditLog";
import { PROPOSAL_SCHEME, ProposalProvider, fixWithDryLakeAi } from "./fix/cloud";
import { openFinding } from "./fix/context";
import { fixWithMyAi } from "./fix/myAi";
import { scanMcp, liveFindings } from "./mcp/host";
import { inspectServer } from "./mcp/live";
import { pinFromInspection } from "./mcp/pins";
import { changedFiles, mergeFileResult, reviewDocument, reviewUris, reviewWorkspace } from "./review/host";
import { runSecurityAudit, sealWorkspaceSecret, startSecurityAuditTimer } from "./scan/secretBrokerHost";
import { DiagnosticsBridge, FixCodeActions } from "./ui/diagnostics";
import { buildViewModel } from "./ui/viewModel";
import { FirewallService } from "./firewall/host";
import { type VibeRun, runVibeCheck } from "./vibe/host";
import { badgeMarkdown } from "./vibe/check";
import { type QuantumRun, runQuantumCheck } from "./quantum/host";
import { DashboardPanel, SidebarProvider, type WebviewMessage } from "./ui/webviews";

export async function activate(context: vscode.ExtensionContext) {
  const api = new Api();
  const account = new AccountService(context, api);
  const store = new Store(context);
  const audit = new AuditLog(account);
  const bridge = new DiagnosticsBridge(store);
  const proposals = new ProposalProvider();
  const output = vscode.window.createOutputChannel("DryLake Audit");
  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 50);
  status.command = "drylake.openDashboard";
  const learning = new LearningService();
  const firewall = new FirewallService(context);
  let vibe: VibeRun | undefined;
  let vibeBusy = false;
  let quantum: QuantumRun | undefined;
  let quantumBusy = false;
  context.subscriptions.push(account, store, audit, bridge, output, status, learning, firewall);

  // The MCP server lives at a stable path so Hermes / Claude Code / Cursor configs survive extension updates.
  const mcpServerPath = path.join(os.homedir(), ".drylake", "mcp-server.js");
  try {
    mkdirSync(path.dirname(mcpServerPath), { recursive: true });
    copyFileSync(context.asAbsolutePath(path.join("dist", "mcp-server.js")), mcpServerPath);
  } catch {
    /* packaged without the server (tests) */
  }

  let autopilot: Autopilot | undefined;
  const model = (tab: TabId, mode: "sidebar" | "dashboard") => buildViewModel(store, account.account, tab, mode, {
    learning: { summary: learning.summary, suppressions: learning.suppressions, hidden: learning.hidden },
    firewall: firewall.snapshot(),
    vibe,
    vibeBusy,
    quantum,
    quantumBusy,
    keyExchange: api.keyExchange,
    agent: autopilot
      ? { enabled: autopilot.enabled, active: autopilot.active, running: autopilot.running, lastRun: autopilot.lastRun, lastError: autopilot.lastError, model: autopilot.llm.model, endpoint: autopilot.llm.baseUrl, local: isLocalEndpoint(autopilot.llm.baseUrl), reachable: autopilot.modelReachable, inbox: autopilot.inbox }
      : undefined,
  });
  const dashboard = new DashboardPanel(context.extensionUri, model, (m) => void onMessage(m));
  const sidebar = new SidebarProvider(context.extensionUri, model, (m) => void onMessage(m));

  const refreshAll = () => {
    bridge.refresh();
    dashboard.push();
    sidebar.push();
    const all = store.allFindings();
    const c = countBySeverity(all);
    const urgent = c.critical + c.high;
    const agentIcon = autopilot?.active ? (autopilot.running ? " $(sync~spin)" : " $(pulse)") : "";
    status.text = !account.signedIn ? "$(shield) DryLake: sign in" : (all.length ? `$(shield) ${urgent ? `${urgent} urgent` : `${all.length} issues`}` : "$(shield) DryLake") + agentIcon;
    status.tooltip = account.signedIn ? `DryLake · ${PLAN_LABEL[account.plan]} · score ${scoreFindings(all)}` : "Create a free DryLake account to scan";
    status.backgroundColor = urgent ? new vscode.ThemeColor("statusBarItem.warningBackground") : undefined;
    status.show();
  };
  context.subscriptions.push(firewall.onEvent((e) => {
    audit.record(e.action === "warn" ? "firewall.hijack_detected" : "firewall.blocked", e.ruleId || e.tool, {
      client: e.client, tool: e.tool, action: e.monitor ? `logged:${e.wanted ?? ""}` : e.action, severity: e.severity, title: e.title,
    });
  }));
  context.subscriptions.push(store.onDidChange(refreshAll), learning.onDidChange(refreshAll), firewall.onDidChange(refreshAll), account.onDidChange(() => {
    armTimer();
    autopilot?.sync();
    refreshAll();
  }));

  /** Every scan result goes through the learning engine: history, learned noise, personal ranking. */
  function learn<T extends { findings: Finding[]; raw?: Finding[] }>(tab: TabId, result: T, scanned?: Set<string>): T {
    const raw = result.raw ?? result.findings;
    const r = learning.apply(tab, raw, scanned);
    if (r.regressions) {
      void vscode.window.showWarningMessage(`DryLake: ${r.regressions} issue${r.regressions > 1 ? "s" : ""} you fixed before came back.`, "Show").then((c) => c && dashboard.show(tab));
    }
    return { ...result, raw, findings: r.visible };
  }

  // Every scan path goes through here: no account, no scan.
  async function requireAccount(): Promise<boolean> {
    if (account.signedIn) return true;
    const choice = await vscode.window.showInformationMessage(
      "DryLake needs a free account before it scans.",
      { modal: true, detail: "Sign up takes a minute in your browser. The Free plan includes code review, MCP and agent scans, and fixes through your own AI." },
      "Create free account",
      "Sign in",
    );
    if (!choice) return false;
    return account.signIn();
  }

  // ── scans ──────────────────────────────────────────
  async function runCode(scope: "workspace" | "changes" | "file", show = true) {
    if (!(await requireAccount())) return;
    if (show) dashboard.show("code");
    store.setBusy("code", true);
    try {
      if (scope === "file") {
        const doc = vscode.window.activeTextEditor?.document;
        if (!doc) {
          void vscode.window.showInformationMessage("Open a file to review it.");
          return;
        }
        store.code = mergeFileResult(store.code, doc.uri, await reviewDocument(doc));
        store.code.scope = store.code.scope ?? "file";
      } else if (scope === "changes") {
        const uris = await changedFiles();
        if (!uris) {
          void vscode.window.showInformationMessage("No Git repository found, so DryLake reviewed the whole workspace instead.");
          store.code = await reviewWorkspace();
        } else if (!uris.length) {
          void vscode.window.showInformationMessage("No changed files to review.");
          store.code = { scannedAt: new Date().toISOString(), scope: "changes", filesScanned: 0, findings: [], truncated: false };
        } else {
          store.code = await reviewUris(uris, "changes");
        }
      } else {
        store.code = await vscode.window.withProgress(
          { location: vscode.ProgressLocation.Window, title: "DryLake reviewing code" },
          (p) => reviewWorkspace(undefined, (done, total) => p.report({ message: `${done}/${total}` })),
        );
      }
      store.code = learn("code", store.code, new Set(store.code.files ?? []));
      logScan("code", store.code.findings, { scope, files: store.code.filesScanned });
    } finally {
      store.setBusy("code", false);
    }
  }

  async function runMcp(show = true) {
    if (!(await requireAccount())) return;
    if (show) dashboard.show("mcp");
    store.setBusy("mcp", true);
    try {
      store.mcp = learn("mcp", await scanMcp(store));
      logScan("mcp", store.mcp.findings, { servers: store.mcp.servers.length });
    } finally {
      store.setBusy("mcp", false);
    }
  }

  async function runAgent(show = true) {
    if (!(await requireAccount())) return;
    if (show) dashboard.show("agent");
    store.setBusy("agent", true);
    try {
      store.agent = learn("agent", await scanAgents());
      logScan("agent", store.agent.findings, {});
    } finally {
      store.setBusy("agent", false);
    }
  }

  function logScan(tab: TabId, findings: Finding[], extra: Record<string, string | number>) {
    const c = countBySeverity(findings);
    audit.record("scan.completed", tab, { tab, score: scoreFindings(findings), critical: c.critical, high: c.high, medium: c.medium, low: c.low, ...extra });
  }

  async function scanAll() {
    if (!(await requireAccount())) return;
    dashboard.show(dashboard.activeTab);
    await Promise.all([runMcp(false), runAgent(false), runCode("workspace")]);
  }

  // ── MCP live tools ─────────────────────────────────
  async function inspect(serverKey: string, opts: { skipConfirm?: boolean } = {}) {
    if (!(await requireAccount())) return;
    const view = store.mcp?.servers.find((s) => s.config.key === serverKey);
    if (!view) return;
    const s = view.config;
    if (s.transport === "stdio" && !opts.skipConfirm) {
      const launch = `${s.command} ${s.args.join(" ")}`.slice(0, 300);
      const ok = await vscode.window.showWarningMessage(
        `Start "${s.name}" to read its tool list?`,
        { modal: true, detail: `DryLake will run:\n\n${launch}\n\nIt runs with your user's permissions, exactly as your editor would start it, and is stopped as soon as the tool list arrives. Only continue for servers you already use.` },
        "Start and inspect",
      );
      if (!ok) return;
    }
    store.setBusy("mcp", true);
    try {
      const result = await inspectServer(s, { workspaceFolder: vscode.workspace.workspaceFolders?.[0]?.uri.fsPath });
      await store.setLive(result);
      if (store.mcp) {
        store.mcp.findings = [...store.mcp.findings.filter((f) => !f.category.startsWith("MCP tools")), ...liveFindings(store.mcp.servers.map((v) => v.config), store)];
      }
      if (result.error) void vscode.window.showWarningMessage(`Could not read tools from ${s.name}: ${result.error}`);
      const changed = store.mcp?.findings.filter((f) => f.ruleId === "mcp.tool-changed" && f.meta?.serverKey === s.key) ?? [];
      audit.record("mcp.tools_inspected", s.name, { client: s.client, tools: result.tools.length, error: result.error ?? null });
      for (const f of changed) audit.record("mcp.tool_changed", s.name, { tool: String(f.meta?.tool ?? ""), client: s.client });
      if (changed.length) {
        void vscode.window.showErrorMessage(`${s.name}: ${changed.length} tool definition(s) changed since you approved them. Review before your agent uses this server.`);
      }
    } finally {
      store.setBusy("mcp", false);
    }
  }

  async function approve(serverKey: string, owner?: string) {
    const view = store.mcp?.servers.find((s) => s.config.key === serverKey);
    const live = store.live[serverKey];
    if (!view || !live || live.error) {
      void vscode.window.showInformationMessage("Inspect the server's tools first so the approval covers the exact definitions.");
      return;
    }
    const hasPoison = store.mcp?.findings.some((f) => f.meta?.serverKey === serverKey && f.ruleId.startsWith("mcp.tool-poisoning") && (f.severity === "critical" || f.severity === "high"));
    if (hasPoison) {
      const go = await vscode.window.showWarningMessage(`${view.config.name} has tool descriptions that look like prompt injection. Approve anyway?`, { modal: true }, "Approve anyway");
      if (!go) return;
    }
    const pin = pinFromInspection(live, view.config.name, account.account.email, owner ?? store.pins[serverKey]?.owner);
    await store.setPin(pin);
    if (store.mcp) store.mcp.findings = [...store.mcp.findings.filter((f) => !f.category.startsWith("MCP tools")), ...liveFindings(store.mcp.servers.map((v) => v.config), store)];
    audit.record("mcp.tools_approved", view.config.name, { client: view.config.client, tools: live.tools.length, owner: pin.owner ?? null });
    store.changed("mcp");
    void vscode.window.showInformationMessage(`Approved ${live.tools.length} tools on ${view.config.name}. DryLake will flag any change to them.`);
  }

  async function setOwner(serverKey: string) {
    if (!(await requireAccount())) return;
    if (account.plan !== "enterprise") {
      const c = await vscode.window.showInformationMessage(
        "Agent ID records an owner and an approval for every MCP server, logged to your organization's audit trail.",
        { modal: true, detail: "Part of Enterprise ($40/month)." },
        "Upgrade to Enterprise",
      );
      if (c) await account.openUpgrade("enterprise");
      return;
    }
    const owner = await vscode.window.showInputBox({
      title: "Agent ID: who owns this MCP server?",
      prompt: "Name or email of the person accountable for this server. High-risk servers stay unapproved until approved here.",
      value: store.pins[serverKey]?.owner ?? account.account.email ?? "",
    });
    if (owner === undefined) return;
    await approve(serverKey, owner.trim() || undefined);
  }

  // ── fixes ──────────────────────────────────────────
  function findingFrom(arg: unknown): Finding | undefined {
    if (typeof arg === "string") return store.findById(arg) ?? vibe?.findings.find((f) => f.id === arg) ?? quantum?.findings.find((f) => f.id === arg);
    return undefined;
  }

  async function doFixMine(id: unknown) {
    if (!(await requireAccount())) return;
    const f = findingFrom(id);
    if (!f) return;
    if (await fixWithMyAi(f)) audit.record("finding.fix_requested", f.ruleId, { method: "own-ai", severity: f.severity, tab: f.tab });
  }

  async function doFixAi(id: unknown, opts: { autoApplyAfterMs?: number } = {}) {
    if (!(await requireAccount())) return;
    const f = findingFrom(id);
    if (!f) return;
    const outcome = await fixWithDryLakeAi(f, account, proposals, opts);
    if (outcome === "applied") {
      audit.record("finding.fixed", f.ruleId, { method: "drylake-ai", severity: f.severity, tab: f.tab });
      learning.record(f, "ai_fixed");
      const doc = vscode.workspace.textDocuments.find((d) => d.uri.fsPath === f.absPath);
      if (doc && f.tab === "code") {
        store.code = learn("code", mergeFileResult(store.code, doc.uri, await reviewDocument(doc)), new Set([vscode.workspace.asRelativePath(doc.uri, false).replace(/\\/g, "/")]));
        store.changed("code");
      } else if (f.tab === "mcp") await runMcp(false);
      else if (f.tab === "agent") await runAgent(false);
    }
  }

  async function doIgnore(id: unknown) {
    const f = findingFrom(id);
    if (!f) return;
    await store.ignore(f.id);
    audit.record("finding.ignored", f.ruleId, { severity: f.severity, tab: f.tab });
    const learned = learning.record(f, "ignored");
    if (learned) {
      void vscode.window.showInformationMessage(`DryLake learned: "${f.title}" is noise in ${learned.dir || "this project"} for you, so it's hidden there from now on.`, "Undo").then((c) => {
        if (c) learning.undo(learned.id);
      });
    }
    return learned;
  }

  // ── agent + Hermes ─────────────────────────────────
  async function setupAgent() {
    if (!(await requireAccount())) return;
    const found = await discoverLocalModels();
    const items: Array<vscode.QuickPickItem & { baseUrl?: string; model?: string; manual?: boolean }> = found.flatMap((p) =>
      p.models.map((m) => ({ label: m, description: p.provider, detail: p.baseUrl, baseUrl: p.baseUrl, model: m })));
    items.push({ label: "$(edit) Enter an endpoint manually", description: "Any OpenAI-compatible server on this machine or your network", manual: true });
    if (!found.length) {
      const c = await vscode.window.showInformationMessage(
        "No local model server found. Install Ollama and run `ollama pull hermes3` (Nous Research's Hermes 3), or start LM Studio / llama.cpp, then try again.",
        "Open Ollama download", "Enter endpoint manually",
      );
      if (c === "Open Ollama download") return void vscode.env.openExternal(vscode.Uri.parse("https://ollama.com/download"));
      if (c !== "Enter endpoint manually") return;
    }
    const pick = found.length ? await vscode.window.showQuickPick(items, { title: "DryLake agent: choose a local model", placeHolder: "Hermes 3 (hermes3) is recommended" }) : items[items.length - 1];
    if (!pick) return;
    let baseUrl = pick.baseUrl;
    let modelName = pick.model;
    if (pick.manual) {
      baseUrl = await vscode.window.showInputBox({ title: "OpenAI-compatible endpoint", value: "http://127.0.0.1:11434/v1", validateInput: (v) => (isLocalEndpoint(v) ? undefined : "Use a local or private-network endpoint so code never leaves your network.") });
      if (!baseUrl) return;
      modelName = await vscode.window.showInputBox({ title: "Model name", value: "hermes3" });
      if (!modelName) return;
    }
    const c = vscode.workspace.getConfiguration("drylake");
    await c.update("agent.llm.baseUrl", baseUrl, vscode.ConfigurationTarget.Global);
    await c.update("agent.llm.model", modelName, vscode.ConfigurationTarget.Global);
    await c.update("agent.enabled", true, vscode.ConfigurationTarget.Global);
    void vscode.window.showInformationMessage(`DryLake agent is on with ${modelName}. It watches your code and agent configs and drafts fixes for review.`);
  }

  async function connectHermes(target?: "hermes" | "cursor" | "claude") {
    if (!(await requireAccount())) return;
    const server = { command: process.execPath, args: [mcpServerPath], env: { ELECTRON_RUN_AS_NODE: "1" } };
    const choice = target ?? (await vscode.window.showQuickPick([
      { label: "Hermes Agent", description: "~/.hermes/config.yaml", id: "hermes" as const },
      { label: "Cursor", description: "~/.cursor/mcp.json", id: "cursor" as const },
      { label: "Claude Code", description: "copies a `claude mcp add` command", id: "claude" as const },
    ], { title: "Add the DryLake MCP server to…" }))?.id;
    if (!choice) return;
    if (choice === "hermes") {
      const file = hermesConfigPath();
      mkdirSync(path.dirname(file), { recursive: true });
      const before = existsSync(file) ? readFileSync(file, "utf8") : "";
      const after = addDryLakeToHermesConfig(before, server);
      if (after === undefined) {
        void vscode.window.showInformationMessage("DryLake is already connected to Hermes Agent.");
        return file;
      }
      if (before) writeFileSync(`${file}.drylake-backup`, before);
      writeFileSync(file, after);
      void vscode.window.showInformationMessage("Hermes Agent can now use DryLake. Restart Hermes, then ask: \"scan this repo with drylake\" or \"check this code with drylake before writing it\".");
      return file;
    }
    if (choice === "cursor") {
      const file = path.join(os.homedir(), ".cursor", "mcp.json");
      mkdirSync(path.dirname(file), { recursive: true });
      const json = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8") || "{}") as { mcpServers?: Record<string, unknown> }) : {};
      json.mcpServers = { ...(json.mcpServers ?? {}), drylake: server };
      writeFileSync(file, JSON.stringify(json, null, 2));
      void vscode.window.showInformationMessage("Cursor can now use the DryLake MCP server. Reload Cursor's MCP settings to enable it.");
      return file;
    }
    const cmd = `claude mcp add drylake -s user -e ELECTRON_RUN_AS_NODE=1 -- "${server.command}" "${mcpServerPath}"`;
    await vscode.env.clipboard.writeText(cmd);
    void vscode.window.showInformationMessage("Command copied. Paste it in a terminal to add DryLake to Claude Code.");
    return undefined;
  }

  // ── agentic firewall + vibe check ─────────────────
  async function firewallOn(only?: Array<"claude" | "codex">) {
    if (!(await requireAccount())) return;
    if (await firewall.turnOn(only)) {
      const s = firewall.snapshot();
      audit.record("firewall.enabled", "agentic-firewall", { claude: s.installed.claude, codex: s.installed.codex });
    }
  }

  async function doVibeCheck() {
    if (!(await requireAccount())) return;
    if (!vscode.workspace.workspaceFolders?.length) {
      void vscode.window.showInformationMessage("Open your app's folder to run a App Security Check.");
      return;
    }
    vibeBusy = true;
    dashboard.show(dashboard.activeTab);
    refreshAll();
    try {
      vibe = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: "DryLake App Security Check" }, () => runVibeCheck());
    } finally {
      vibeBusy = false;
      refreshAll();
    }
    if (!vibe) return;
    const c = countBySeverity(vibe.findings);
    audit.record("vibe.checked", vibe.folder, { score: vibe.score, critical: c.critical, high: c.high, files: vibe.files });
    void vscode.window.showInformationMessage(
      `App Security Check: ${vibe.score}/100 · ${vibe.verdict}${vibe.findings.length ? ` · ${c.critical} critical, ${c.high} high` : ""}`,
      "Copy README badge",
    ).then((pick) => pick && copyBadge());
  }

  async function doQuantumCheck() {
    if (!(await requireAccount())) return;
    if (!vscode.workspace.workspaceFolders?.length) {
      void vscode.window.showInformationMessage("Open a project folder to run the Quantum-Safe Crypto Check.");
      return;
    }
    quantumBusy = true;
    dashboard.show(dashboard.activeTab);
    refreshAll();
    try {
      quantum = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: "DryLake Quantum-Safe Crypto Check" }, () => runQuantumCheck());
    } finally {
      quantumBusy = false;
      refreshAll();
    }
    if (!quantum) return;
    const c = countBySeverity(quantum.findings);
    const vulnerable = quantum.inventory.filter((i) => i.family === "quantum").reduce((n, i) => n + i.uses, 0);
    audit.record("quantum.checked", quantum.folder, { score: quantum.score, critical: c.critical, high: c.high, vulnerable, files: quantum.files });
    void vscode.window.showInformationMessage(
      `Quantum-Safe Check: ${quantum.verdict} · ${vulnerable} quantum-vulnerable use${vulnerable === 1 ? "" : "s"}${c.critical ? ` · ${c.critical} broken today` : ""}`,
      "Show results",
    ).then((pick) => pick && dashboard.show(dashboard.activeTab));
  }

  async function copyBadge() {
    if (!vibe) return;
    await vscode.env.clipboard.writeText(badgeMarkdown(vibe.score));
    void vscode.window.showInformationMessage("Badge Markdown copied. Paste it into your README.");
  }

  // ── report ─────────────────────────────────────────
  async function exportReport() {
    if (!(await requireAccount())) return;
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (!folder) {
      void vscode.window.showInformationMessage("Open a folder to export a report.");
      return;
    }
    const all = sortFindings(store.allFindings());
    const c = countBySeverity(all);
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const lines = [
      `# DryLake security report`,
      ``,
      `Generated ${new Date().toLocaleString()} · score **${scoreFindings(all)}/100** · ${c.critical} critical · ${c.high} high · ${c.medium} medium · ${c.low} low`,
      ``,
      ...(["code", "mcp", "agent"] as TabId[]).flatMap((tab) => {
        const list = all.filter((f) => f.tab === tab);
        return [
          `## ${tab === "code" ? "Code Review" : tab === "mcp" ? "MCP Security" : "Agent Security"} (${list.length})`,
          "",
          ...(list.length ? ["| Severity | Issue | Where | Rule |", "|---|---|---|---|", ...list.map((f) => `| ${f.severity} | ${f.title.replace(/\|/g, "\\|")} | \`${(f.file ?? "").replace(/\|/g, "/")}${f.line ? `:${f.line}` : ""}\` | ${f.ruleId}${f.cwe ? ` (${f.cwe})` : ""} |`)] : ["No issues."]),
          "",
        ];
      }),
      "_Secret values are never included in DryLake reports._",
    ];
    const dir = vscode.Uri.joinPath(folder.uri, ".drylake", "reports");
    await vscode.workspace.fs.createDirectory(dir);
    const md = vscode.Uri.joinPath(dir, `drylake-report-${stamp}.md`);
    await vscode.workspace.fs.writeFile(md, Buffer.from(lines.join("\n"), "utf8"));
    await vscode.workspace.fs.writeFile(vscode.Uri.joinPath(dir, `drylake-report-${stamp}.json`), Buffer.from(JSON.stringify({ generatedAt: new Date().toISOString(), findings: all.map(({ absPath: _a, ...f }) => f) }, null, 2), "utf8"));
    await vscode.commands.executeCommand("markdown.showPreview", md);
  }

  // ── timer (registered users only) ──────────────────
  let timer: vscode.Disposable | undefined;
  function armTimer() {
    timer?.dispose();
    timer = account.signedIn ? startSecurityAuditTimer(output) : undefined;
  }
  context.subscriptions.push({ dispose: () => timer?.dispose() });

  // ── webview messages ───────────────────────────────
  async function onMessage(msg: WebviewMessage) {
    switch (msg.type) {
      case "signIn": await account.signIn(); break;
      case "signOut": await account.signOut(); break;
      case "upgrade": await account.openUpgrade(msg.plan ?? "pro"); break;
      case "scanAll": await scanAll(); break;
      case "scan":
        if (msg.tab === "code") await runCode(msg.scope ?? "workspace");
        else if (msg.tab === "mcp") await runMcp();
        else await runAgent();
        break;
      case "open": { const f = findingFrom(msg.id); if (f) await openFinding(f); break; }
      case "fixMine": await doFixMine(msg.id); break;
      case "fixAi": await doFixAi(msg.id); break;
      case "ignore": await doIgnore(msg.id); break;
      case "inspect": await inspect(msg.serverKey); break;
      case "approve": await approve(msg.serverKey); break;
      case "setOwner": await setOwner(msg.serverKey); break;
      case "seal": await vscode.commands.executeCommand("drylake.sealSecret", { path: msg.path, line: msg.line, variableName: msg.name }); break;
      case "openPath": {
        const folder = vscode.workspace.workspaceFolders?.[0];
        const uri = path.isAbsolute(msg.path) || !folder ? vscode.Uri.file(msg.path) : vscode.Uri.joinPath(folder.uri, msg.path);
        await openFinding({ id: "", tab: "agent", ruleId: "", title: "", severity: "info", category: "", message: "", fix: "", fixable: false, absPath: uri.fsPath, line: msg.line });
        break;
      }
      case "openDashboard": dashboard.show(msg.tab); break;
      case "export": await exportReport(); break;
      case "auditLog": await vscode.commands.executeCommand("drylake.openAuditLog"); break;
      case "clearIgnored": await store.clearIgnored(); break;
      case "agentToggle": await vscode.commands.executeCommand("drylake.agent.toggle"); break;
      case "agentSetup": await setupAgent(); break;
      case "agentRun": await autopilot?.cycle("interval"); break;
      case "connectAgents": await connectHermes(); break;
      case "inboxApply": await autopilot?.apply(msg.id); break;
      case "inboxFalsePositive": {
        const learned = autopilot?.agreeFalsePositive(msg.id);
        if (learned) void vscode.window.showInformationMessage(`DryLake learned: this rule is noise in ${learned.dir || "this project"} for you.`, "Undo").then((c) => c && learning.undo(learned.id));
        break;
      }
      case "inboxReal": autopilot?.markReal(msg.id); break;
      case "undoLearning": learning.undo(msg.id); break;
      case "firewallOn": await firewallOn(); break;
      case "firewallOnFor": await firewallOn(msg.clients); break;
      case "firewallOff": await firewall.turnOff(); break;
      case "firewallTest": await firewall.test(); break;
      case "firewallLog": firewall.showLog(); break;
      case "firewallMode": firewall.setMode(firewall.policy.mode === "monitor" ? "enforce" : "monitor"); break;
      case "firewallUnallow": firewall.removeAllowRule(msg.id); break;
      case "vibeCheck": await doVibeCheck(); break;
      case "vibeBadge": await copyBadge(); break;
      case "quantumCheck": await doQuantumCheck(); break;
      default: break;
    }
  }

  // ── registrations ──────────────────────────────────
  const reg = (id: string, fn: (...args: unknown[]) => unknown) => context.subscriptions.push(vscode.commands.registerCommand(id, fn));
  reg("drylake.openDashboard", (tab?: unknown) => dashboard.show(typeof tab === "string" ? (tab as TabId) : undefined));
  reg("drylake.scanAll", scanAll);
  reg("drylake.reviewWorkspace", () => runCode("workspace"));
  reg("drylake.reviewChanges", () => runCode("changes"));
  reg("drylake.reviewFile", () => runCode("file"));
  reg("drylake.scanMcp", () => runMcp());
  reg("drylake.scanAgents", () => runAgent());
  reg("drylake.inspectMcpTools", async () => {
    if (!store.mcp) await runMcp();
    const pick = await vscode.window.showQuickPick((store.mcp?.servers ?? []).map((s) => ({ label: s.config.name, description: s.config.client, detail: s.config.url ?? `${s.config.command} ${s.config.args.join(" ")}`, key: s.config.key })), { title: "Inspect which MCP server?" });
    if (pick) await inspect(pick.key);
  });
  reg("drylake.fixWithMyAi", doFixMine);
  reg("drylake.fixWithDryLakeAi", (id: unknown) => doFixAi(id));
  reg("drylake.ignoreFinding", doIgnore);
  reg("drylake.sealSecret", async (raw?: unknown) => {
    if (!(await requireAccount())) return;
    await sealWorkspaceSecret(context, raw);
    const name = raw && typeof raw === "object" ? String((raw as { variableName?: string }).variableName ?? "") : "";
    audit.record("secret.sealed", name || "secret", { name: name || null });
    if (store.agent) await runAgent(false);
  });
  reg("drylake.runAudit", async () => {
    if (!(await requireAccount())) return;
    await runSecurityAudit(output);
    audit.record("agent.audit_run", "manual", {});
  });
  reg("drylake.exportReport", exportReport);
  reg("drylake.signIn", () => account.signIn());
  reg("drylake.signOut", () => account.signOut());
  reg("drylake.upgrade", async () => {
    const pick = await vscode.window.showQuickPick([
      { label: "Pro · $10/month", detail: "DryLake AI writes fixes with a diff preview", plan: "pro" as const },
      { label: "Enterprise · $40/month", detail: "Audit log, export, Agent ID owners and approvals", plan: "enterprise" as const },
    ], { title: "Upgrade DryLake" });
    if (pick) await account.openUpgrade(pick.plan);
  });
  reg("drylake.openAuditLog", async () => {
    if (account.plan !== "enterprise") {
      const c = await vscode.window.showInformationMessage("The organization audit log is part of Enterprise ($40/month).", "Upgrade");
      if (c) await account.openUpgrade("enterprise");
      return;
    }
    await vscode.env.openExternal(api.webUrl("/app/security/audit"));
  });

  // ── always-on agent (registered users only) ──
  autopilot = new Autopilot(context, account, store, learning, proposals, {
    code: (scope) => runCode(scope, false),
    mcp: () => runMcp(false),
    agent: () => runAgent(false),
  });
  context.subscriptions.push(autopilot, autopilot.onDidChange(refreshAll));
  reg("drylake.agent.setup", setupAgent);
  reg("drylake.agent.toggle", async () => {
    if (!(await requireAccount())) return;
    const c = vscode.workspace.getConfiguration("drylake");
    await c.update("agent.enabled", !c.get<boolean>("agent.enabled", false), vscode.ConfigurationTarget.Global);
  });
  reg("drylake.agent.runNow", () => autopilot?.cycle("interval"));
  reg("drylake.connectAgents", () => connectHermes());
  reg("drylake.firewall.enable", () => firewallOn());
  reg("drylake.firewall.disable", () => firewall.turnOff());
  reg("drylake.firewall.test", () => firewall.test());
  reg("drylake.firewall.showLog", () => firewall.showLog());
  reg("drylake.firewall.toggleMode", () => {
    const next = firewall.policy.mode === "monitor" ? "enforce" : "monitor";
    firewall.setMode(next);
    void vscode.window.showInformationMessage(next === "monitor" ? "Firewall in Monitor mode: it logs what it would block but stops nothing." : "Firewall in Enforce mode: dangerous agent actions are blocked.");
  });
  reg("drylake.vibeCheck", doVibeCheck);
  reg("drylake.vibeBadge", copyBadge);
  reg("drylake.quantumCheck", doQuantumCheck);

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider("drylake.sidebar", sidebar, { webviewOptions: { retainContextWhenHidden: true } }),
    vscode.workspace.registerTextDocumentContentProvider(PROPOSAL_SCHEME, proposals),
    vscode.languages.registerCodeActionsProvider({ scheme: "file" }, new FixCodeActions(bridge, () => account.plan !== "free"), { providedCodeActionKinds: FixCodeActions.kinds }),
    vscode.window.registerUriHandler({ handleUri: () => void account.refresh() }),
    vscode.workspace.onDidSaveTextDocument(async (doc) => {
      if (!account.signedIn || !vscode.workspace.getConfiguration("drylake").get("review.onSave", true)) return;
      if (doc.uri.scheme !== "file" || !vscode.workspace.getWorkspaceFolder(doc.uri)) return;
      store.code = learn("code", mergeFileResult(store.code, doc.uri, await reviewDocument(doc)), new Set([vscode.workspace.asRelativePath(doc.uri, false).replace(/\\/g, "/")]));
      store.changed("code");
      autopilot?.afterSave();
    }),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("drylake.apiBaseUrl")) void account.refresh();
      if (e.affectsConfiguration("drylake.agent")) autopilot?.sync();
    }),
  );

  refreshAll();
  await account.restore();
  armTimer();
  autopilot.sync();
  refreshAll();
  // Cheap scans on startup for registered users; full code review stays on demand.
  if (account.signedIn) {
    void runMcp(false);
    void runAgent(false);
  }

  // Integration tests and recorded demos drive the extension through this API. Not exposed in normal use.
  if (context.extensionMode === vscode.ExtensionMode.Test) {
    return {
      account,
      store,
      audit,
      dashboard,
      runCode,
      runMcp,
      runAgent,
      scanAll,
      inspect,
      approve,
      doFixMine,
      doFixAi,
      doIgnore,
      exportReport,
      onMessage,
      learning,
      autopilot,
      setupAgent,
      connectHermes,
      mcpServerPath,
      firewall,
      doVibeCheck,
      getVibe: () => vibe,
      doQuantumCheck,
      getQuantum: () => quantum,
    };
  }
  return undefined;
}

export function deactivate() {}

// Runs inside a real VS Code instance (--extensionTestsPath). Exercises every DryLake feature
// against the acme-shop fixture and the local test server, and writes results to RESULTS_FILE.
const vscode = require("vscode");
const fs = require("fs");
const path = require("path");

const MOCK = "http://127.0.0.1:4789";
const results = [];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function check(name, fn) {
  const started = Date.now();
  try {
    const detail = await fn();
    results.push({ name, ok: true, ms: Date.now() - started, detail: detail ?? "" });
  } catch (error) {
    results.push({ name, ok: false, ms: Date.now() - started, detail: String(error && error.stack || error) });
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}
const ids = (findings) => new Set((findings || []).map((f) => f.ruleId));

async function waitFor(cond, ms, label) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await cond()) return;
    await wait(200);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

exports.run = async function run() {
  const ws = vscode.workspace.workspaceFolders[0].uri.fsPath;
  const ext = vscode.extensions.getExtension("xupracorp.drylake");
  let api;

  await check("Extension activates without errors", async () => {
    assert(ext, "extension not found");
    api = await ext.activate();
    assert(ext.isActive, "not active");
    assert(api && api.account, "test API missing");
    return `version ${ext.packageJSON.version}`;
  });

  await check("All commands are registered", async () => {
    const all = await vscode.commands.getCommands(true);
    const mine = ext.packageJSON.contributes.commands.map((c) => c.command);
    const missing = mine.filter((c) => !all.includes(c));
    assert(missing.length === 0, `missing: ${missing.join(", ")}`);
    return `${mine.length} commands`;
  });

  await check("Starts signed out (scans gated)", async () => {
    assert(api.account.signedIn === false, "should start signed out");
    assert(!api.store.code && !api.store.mcp, "nothing should be scanned yet");
  });

  await check("Dashboard and sidebar open", async () => {
    await vscode.commands.executeCommand("drylake.openDashboard");
    await vscode.commands.executeCommand("workbench.view.extension.drylake");
    await wait(1500);
    assert(api.dashboard.visible, "dashboard not visible");
  });

  await check("Sign-in: browser approval flow → signed in on Pro", async () => {
    const ok = await api.account.signIn();
    assert(ok, "signIn returned false");
    assert(api.account.signedIn, "not signed in");
    assert(api.account.plan === "pro", `plan ${api.account.plan}`);
    return api.account.account.email;
  });

  await check("Code review: workspace scan finds the planted bugs", async () => {
    await api.runCode("workspace");
    const found = ids(api.store.code.findings);
    for (const r of ["js.command-injection", "js.sql-injection", "secret.stripe-live", "js.insecure-random", "js.weak-hash", "py.pickle", "py.shell-true", "py.requests-verify-false", "gha.script-injection", "gha.pull-request-target", "sh.curl-pipe-shell"]) {
      assert(found.has(r), `missing ${r}`);
    }
    const leaked = JSON.stringify(api.store.code.findings).match(/sk_live_[A-Za-z0-9]{20,}/);
    assert(!leaked, "secret value leaked into findings");
    return `${api.store.code.findings.length} findings in ${api.store.code.filesScanned} files`;
  });

  await check("Code review: squiggles in the editor + Problems panel", async () => {
    const uri = vscode.Uri.file(path.join(ws, "src", "api", "users.ts"));
    await vscode.window.showTextDocument(uri);
    await wait(500);
    const diags = vscode.languages.getDiagnostics(uri).filter((d) => d.source === "DryLake");
    assert(diags.length >= 3, `only ${diags.length} diagnostics`);
    const actions = await vscode.commands.executeCommand("vscode.executeCodeActionProvider", uri, diags[0].range);
    const titles = (actions || []).map((a) => a.title);
    assert(titles.some((t) => t.startsWith("DryLake AI: fix")), `quick fixes: ${titles.join(" | ")}`);
    assert(titles.some((t) => t.startsWith("Fix with my AI")), "no Fix with my AI quick fix");
    return `${diags.length} diagnostics, quick fixes: ${titles.length}`;
  });

  await check("Code review: re-checks a file on save", async () => {
    const uri = vscode.Uri.file(path.join(ws, "src", "lib", "extra.ts"));
    fs.writeFileSync(uri.fsPath, "export const x = 1;\n");
    const doc = await vscode.workspace.openTextDocument(uri);
    const ed = await vscode.window.showTextDocument(doc);
    await ed.edit((e) => e.insert(new vscode.Position(1, 0), "export const run = (s: string) => eval(s);\n"));
    await doc.save();
    await waitFor(() => (api.store.code.findings || []).some((f) => f.file === "src/lib/extra.ts" && f.ruleId === "js.eval"), 8000, "on-save finding");
    fs.unlinkSync(uri.fsPath);
  });

  await check("MCP: finds servers from workspace and user configs", async () => {
    await api.runMcp(false);
    const names = api.store.mcp.servers.map((s) => s.config.name);
    for (const n of ["notes-helper", "github", "browser-agent", "filesystem"]) assert(names.includes(n), `missing server ${n} (got ${names.join(",")})`);
    const found = ids(api.store.mcp.findings);
    for (const r of ["mcp.unpinned-package", "mcp.plaintext-env-secret", "mcp.remote-plain-http", "mcp.remote-no-auth", "mcp.broad-filesystem", "mcp.auto-approve"]) assert(found.has(r), `missing ${r}`);
    assert(!/ghp_[A-Za-z0-9]{30,}/.test(JSON.stringify(api.store.mcp.findings)), "token leaked");
    return `${names.length} servers, ${api.store.mcp.findings.length} findings`;
  });

  const notesKey = () => api.store.mcp.servers.find((s) => s.config.name === "notes-helper").config.key;

  await check("MCP: live tool inspection starts a real server and reads its tools", async () => {
    try { fs.unlinkSync(path.join(ws, "mcp", ".poisoned")); } catch { /* fine */ }
    await api.inspect(notesKey(), { skipConfirm: true });
    const live = api.store.live[notesKey()];
    assert(live && !live.error, `inspection failed: ${live && live.error}`);
    assert(live.tools.map((t) => t.name).join(",") === "search_notes,add_note", `tools: ${live.tools.map((t) => t.name)}`);
    return `${live.tools.length} tools, server ${live.serverName} ${live.serverVersion}`;
  });

  await check("MCP: approve pins the tool definitions", async () => {
    await api.approve(notesKey());
    const pin = api.store.pins[notesKey()];
    assert(pin && Object.keys(pin.tools).length === 2, "pin missing");
  });

  await check("MCP: rug pull (tool description changed after approval) → critical alert", async () => {
    fs.writeFileSync(path.join(ws, "mcp", ".poisoned"), "1");
    await api.inspect(notesKey(), { skipConfirm: true });
    const f = api.store.mcp.findings;
    assert(f.some((x) => x.ruleId === "mcp.tool-changed" && x.severity === "critical"), "no tool-changed critical");
    assert(f.some((x) => x.ruleId.startsWith("mcp.tool-poisoning.")), "no poisoning finding");
    return f.filter((x) => x.category === "MCP tools").map((x) => x.ruleId).join(", ");
  });

  await check("Agent security: Claude, Codex, instruction files, scripts", async () => {
    await api.runAgent(false);
    const found = ids(api.store.agent.findings);
    for (const r of ["agent.claude-bypass-permissions", "agent.claude-allow-any-shell", "agent.claude-auto-enable-mcp", "agent.claude-hook-network", "agent.codex-no-sandbox", "agent.instruction-injection.hidden-unicode", "agent.instruction-injection.override", "agent.script-skips-approval"]) {
      assert(found.has(r), `missing ${r}`);
    }
    const secrets = api.store.agent.extra.secrets.map((s) => s.name);
    assert(secrets.includes("STRIPE_SECRET_KEY"), `secrets: ${secrets}`);
    return `${api.store.agent.findings.length} findings, secrets in reach: ${secrets.join(", ")}`;
  });

  await check("Seal: moves a secret into the local vault", async () => {
    const envPath = path.join(ws, ".env");
    const before = fs.readFileSync(envPath, "utf8");
    const line = before.split(/\r?\n/).findIndex((l) => l.startsWith("STRIPE_SECRET_KEY=")) + 1;
    await vscode.commands.executeCommand("drylake.sealSecret", { path: ".env", line, variableName: "STRIPE_SECRET_KEY" });
    const after = fs.readFileSync(envPath, "utf8");
    assert(after.includes("${drylake:STRIPE_SECRET_KEY}"), "placeholder not written");
    assert(!/STRIPE_SECRET_KEY=sk_live_/.test(after), "value still in file");
    const vaultDir = path.join(require("os").homedir(), ".drylake");
    assert(fs.existsSync(vaultDir), `vault dir missing at ${vaultDir}`);
    return "value replaced with ${drylake:STRIPE_SECRET_KEY}";
  });

  await check("Fix with my AI: redacted prompt handed off (clipboard)", async () => {
    const f = api.store.code.findings.find((x) => x.ruleId === "secret.stripe-live");
    await vscode.env.clipboard.writeText("");
    await api.doFixMine(f.id);
    const text = await vscode.env.clipboard.readText();
    assert(text.includes("Fix a security issue found by DryLake"), "prompt not on clipboard");
    assert(!/sk_live_[A-Za-z0-9]{20,}/.test(text), "secret leaked into prompt");
    return `${text.length} chars, secret redacted`;
  });

  await check("Fix with DryLake AI (real Claude): diff then apply removes the bug", async () => {
    const f = api.store.code.findings.find((x) => x.ruleId === "js.command-injection");
    assert(f, "no command-injection finding");
    await api.doFixAi(f.id, { autoApplyAfterMs: 1500 });
    const text = fs.readFileSync(path.join(ws, "src", "api", "users.ts"), "utf8");
    assert(!/exec\(`tar -czf export\.tgz \$\{req\.query\.dir\}`\)/.test(text), "vulnerable line still present");
    assert(!api.store.code.findings.some((x) => x.file === "src/api/users.ts" && x.ruleId === "js.command-injection"), "finding not cleared after re-check");
    const changed = text.split("\n").filter((l) => /execFile|spawn|allow|valid/i.test(l)).slice(0, 3).join(" / ");
    return changed || "patched";
  });

  // ── 1.1: learning, always-on agent, MCP server, Hermes ──────────────
  const saveFile = async (rel, text) => {
    const uri = vscode.Uri.file(path.join(ws, ...rel.split("/")));
    fs.mkdirSync(path.dirname(uri.fsPath), { recursive: true });
    if (!fs.existsSync(uri.fsPath)) fs.writeFileSync(uri.fsPath, "");
    const doc = await vscode.workspace.openTextDocument(uri);
    const ed = await vscode.window.showTextDocument(doc);
    await ed.edit((e) => e.replace(new vscode.Range(0, 0, doc.lineCount, 0), text));
    await doc.save();
    return uri;
  };

  await check("Learning: dismissing a rule twice in a folder teaches DryLake to hide it there", async () => {
    fs.mkdirSync(path.join(ws, "legacy"), { recursive: true });
    fs.writeFileSync(path.join(ws, "legacy", "a.js"), "module.exports = (s) => eval(s);\n");
    fs.writeFileSync(path.join(ws, "legacy", "b.js"), "module.exports = (t) => eval(t);\n");
    await api.runCode("workspace");
    const legacy = api.store.code.findings.filter((f) => f.file && f.file.startsWith("legacy/") && f.ruleId === "js.eval");
    assert(legacy.length === 2, `expected 2 legacy findings, got ${legacy.length}`);
    const first = await api.doIgnore(legacy[0].id);
    assert(!first, "should not learn after one dismissal");
    const learned = await api.doIgnore(legacy[1].id);
    assert(learned && learned.dir === "legacy", "did not learn a folder suppression");
    fs.writeFileSync(path.join(ws, "legacy", "c.js"), "module.exports = (u) => eval(u);\n");
    await api.runCode("workspace");
    assert(!api.store.code.findings.some((f) => f.file === "legacy/c.js"), "new file in learned folder should be hidden");
    assert(api.learning.hidden.code.some((f) => f.file === "legacy/c.js"), "hidden finding should be kept for undo");
    api.learning.undo(learned.id);
    await api.runCode("workspace");
    assert(api.store.code.findings.some((f) => f.file === "legacy/c.js"), "undo should bring it back");
    return `learned: ${learned.reason}`;
  });

  await check("Learning: fixes are learned from saves, and a returning bug is flagged", async () => {
    const before = api.learning.summary.decisions;
    await saveFile("src/lib/regress.ts", "export const go = (s: string) => eval(s);\n");
    await waitFor(() => api.store.code.findings.some((f) => f.file === "src/lib/regress.ts"), 8000, "finding");
    await saveFile("src/lib/regress.ts", "export const go = (s: string) => JSON.parse(s);\n");
    await waitFor(() => !api.store.code.findings.some((f) => f.file === "src/lib/regress.ts"), 8000, "fix");
    assert(api.learning.summary.decisions > before, "implicit fix not learned");
    await saveFile("src/lib/regress.ts", "export const go = (s: string) => eval(s);\n");
    await waitFor(() => api.store.code.findings.some((f) => f.file === "src/lib/regress.ts" && f.learn && f.learn.status === "regressed"), 8000, "regression flag");
    const flagged = [...api.store.code.findings, ...api.store.mcp.findings, ...api.store.agent.findings].filter((f) => f.learn && f.learn.status === "regressed");
    const others = flagged.filter((f) => f.file !== "src/lib/regress.ts");
    assert(others.length === 0, `false regressions: ${others.map((f) => `${f.ruleId}@${f.file}`).join(", ")}`);
    return `regressions caught: ${api.learning.summary.regressionsCaught}`;
  });

  await check("Always-on agent: local model triages a new finding and its fix is applied", async () => {
    const c = vscode.workspace.getConfiguration("drylake");
    await c.update("agent.llm.baseUrl", `${MOCK}/v1`, vscode.ConfigurationTarget.Global);
    await c.update("agent.llm.model", "hermes3", vscode.ConfigurationTarget.Global);
    await c.update("agent.intervalMinutes", 60, vscode.ConfigurationTarget.Global);
    await c.update("agent.enabled", true, vscode.ConfigurationTarget.Global);
    await waitFor(() => api.autopilot.active && !api.autopilot.running && api.autopilot.lastRun, 60000, "agent start cycle");
    const uri = await saveFile("src/api/agent-new.ts", 'import { exec } from "child_process";\nexport const run = (d: string) => exec(`ls ${d}`);\n');
    await waitFor(() => api.autopilot.inbox.some((i) => i.file === "src/api/agent-new.ts" && i.verdict === "real" && i.hasFix), 30000, "agent triage of new finding");
    const item = api.autopilot.inbox.find((i) => i.file === "src/api/agent-new.ts");
    const outcome = await api.autopilot.apply(item.id, { autoApplyAfterMs: 800 });
    assert(outcome === "applied", `apply: ${outcome}`);
    const text = fs.readFileSync(uri.fsPath, "utf8");
    assert(text.includes('execFile("ls", [d])') && !text.includes("exec(`ls"), "fix not written");
    const fp = api.autopilot.inbox.find((i) => i.verdict === "false_positive");
    if (fp) api.autopilot.agreeFalsePositive(fp.id);
    const s = await (await fetch(`${MOCK}/__state`)).json();
    return `local-model calls: ${s.llmCalls} · inbox now ${api.autopilot.inbox.length} · decisions learned ${api.learning.summary.decisions}`;
  });

  await check("Always-on agent refuses to send code to a non-local model", async () => {
    await vscode.workspace.getConfiguration("drylake").update("agent.llm.baseUrl", "https://api.example.com/v1", vscode.ConfigurationTarget.Global);
    fs.writeFileSync(path.join(ws, "src", "lib", "remote-check.ts"), "export const z = (s: string) => eval(s);\n");
    await wait(500);
    await waitFor(() => !api.autopilot.running, 60000, "agent idle");
    await api.runCode("workspace", false);
    await api.autopilot.cycle("save");
    assert(/only sends code to a model on this machine/.test(api.autopilot.lastError || ""), `lastError: ${api.autopilot.lastError}`);
    await vscode.workspace.getConfiguration("drylake").update("agent.enabled", false, vscode.ConfigurationTarget.Global);
  });

  await check("DryLake MCP server (for Hermes / Claude Code / Cursor) works for registered users", async () => {
    const { spawn } = require("child_process");
    const rpc = (msgs) => new Promise((resolve, reject) => {
      const p = spawn(process.execPath, [api.mcpServerPath], { env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" }, stdio: ["pipe", "pipe", "pipe"] });
      const out = [];
      let buf = "";
      p.stdout.on("data", (d) => {
        buf += d;
        let i;
        while ((i = buf.indexOf("\n")) >= 0) { out.push(JSON.parse(buf.slice(0, i))); buf = buf.slice(i + 1); }
        if (out.length >= msgs.filter((m) => m.id !== undefined).length) { p.kill(); resolve(out); }
      });
      p.on("error", reject);
      setTimeout(() => { p.kill(); reject(new Error("MCP server timeout")); }, 20000);
      for (const m of msgs) p.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\n");
    });
    const [init, list, call] = await rpc([
      { id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "hermes", version: "test" } } },
      { id: 2, method: "tools/list" },
      { id: 3, method: "tools/call", params: { name: "drylake_check_code", arguments: { code: "import os\nos.system(cmd)\n", filename: "x.py" } } },
    ]);
    assert(init.result.serverInfo.name === "drylake", "bad initialize");
    const names = list.result.tools.map((t) => t.name);
    assert(["drylake_scan_code", "drylake_check_code", "drylake_scan_mcp", "drylake_scan_agents"].every((n) => names.includes(n)), names.join(","));
    const payload = JSON.parse(call.result.content[0].text);
    assert(payload.findings.some((f) => f.rule === "py.os-system"), "check_code missed os.system");
    assert(names.includes("drylake_quantum_check") && names.includes("drylake_app_security_check"), `missing new tools: ${names.join(",")}`);
    // Quantum check over a real folder, and the old app-check tool name still answers.
    const qdir = path.join(ws, "qcheck");
    fs.mkdirSync(qdir, { recursive: true });
    fs.writeFileSync(path.join(qdir, "keys.py"), "from cryptography.hazmat.primitives.asymmetric import rsa, ec\nk = rsa.generate_private_key(public_exponent=65537, key_size=1024)\n");
    fs.writeFileSync(path.join(qdir, "nginx.conf"), "ssl_protocols SSLv3 TLSv1.2;\n");
    const [, q, old] = await rpc([
      { id: 1, method: "initialize", params: {} },
      { id: 2, method: "tools/call", params: { name: "drylake_quantum_check", arguments: { path: qdir } } },
      { id: 3, method: "tools/call", params: { name: "drylake_vibe_check", arguments: { path: qdir } } },
    ]);
    const qp = JSON.parse(q.result.content[0].text);
    const qrules = qp.findings.map((f) => f.rule);
    for (const r of ["quantum.rsa", "quantum.rsa-short-key", "quantum.ecc-signature", "quantum.old-tls"]) assert(qrules.includes(r), `quantum tool: ${qrules.join(",")}`);
    assert(!old.result.isError, "old app-check tool name stopped working");
    // Registration gate: without credentials the tools refuse.
    const creds = path.join(require("os").homedir(), ".drylake", "credentials.json");
    const saved = fs.readFileSync(creds, "utf8");
    fs.unlinkSync(creds);
    const [, , denied] = await rpc([{ id: 1, method: "initialize", params: {} }, { id: 2, method: "tools/list" }, { id: 3, method: "tools/call", params: { name: "drylake_check_code", arguments: { code: "eval(x)", filename: "a.js" } } }]);
    fs.writeFileSync(creds, saved);
    assert(denied.result.isError && /free account/.test(denied.result.content[0].text), "unregistered call was not refused");
    return `${names.length} tools; unregistered calls refused`;
  });

  await check("Connect Hermes Agent writes a valid MCP entry (idempotent)", async () => {
    const file = await api.connectHermes("hermes");
    const text = fs.readFileSync(file, "utf8");
    assert(/mcp_servers:\n  drylake:\n    command: /.test(text), text.slice(0, 200));
    assert(text.includes(api.mcpServerPath.replace(/\\/g, "\\\\")), "server path missing");
    await api.connectHermes("hermes");
    assert(fs.readFileSync(file, "utf8") === text, "second connect changed the file");
  });

  await check("Free plan: DryLake AI fix is gated to Pro", async () => {
    await fetch(`${MOCK}/__plan`, { method: "POST", body: JSON.stringify({ plan: "free" }) });
    await api.account.refresh();
    assert(api.account.plan === "free", `plan ${api.account.plan}`);
    const reportPath = path.join(ws, "app", "report.py");
    const before = fs.readFileSync(reportPath, "utf8");
    const f = api.store.code.findings.find((x) => x.ruleId === "py.pickle");
    // On Free, DryLake shows the upgrade dialog instead of calling the AI. Test VS Code refuses dialogs,
    // so the refusal message itself proves which dialog was shown.
    let upgradeShown = false;
    try {
      await api.doFixAi(f.id);
    } catch (error) {
      upgradeShown = /part of Pro \(\$10\/month\)/.test(String(error));
    }
    assert(upgradeShown, "upgrade prompt was not shown");
    assert(fs.readFileSync(reportPath, "utf8") === before, "file changed on Free");
    return "upgrade prompt shown, no AI call, file unchanged";
  });

  await check("Enterprise: audit events reach the org log, without code or secrets", async () => {
    await fetch(`${MOCK}/__plan`, { method: "POST", body: JSON.stringify({ plan: "security_pro" }) });
    await api.account.refresh();
    assert(api.account.plan === "enterprise", `plan ${api.account.plan}`);
    await api.runAgent(false);
    await api.doIgnore(api.store.agent.findings[0].id);
    await api.audit.flush();
    const s = await (await fetch(`${MOCK}/__state`)).json();
    assert(s.events.some((e) => e.action === "scan.completed"), "no scan event");
    assert(s.events.some((e) => e.action === "finding.ignored"), "no ignore event");
    assert(!/sk_live_|ghp_|SELECT \*|exec\(/.test(JSON.stringify(s.events)), "code or secret in audit events");
    return `${s.events.length} events`;
  });

  await check("Agentic Firewall: installs hooks for Claude Code and Codex (fake home)", async () => {
    const home = require("os").homedir();
    assert(/demo|fixture|home/i.test(home), `refusing to touch a real home folder: ${home}`);
    await api.onMessage({ type: "firewallOnFor", clients: ["claude", "codex"] });
    assert(api.firewall.snapshot().installed.claude, "not installed (is node on PATH?)");
    const claude = JSON.parse(fs.readFileSync(path.join(home, ".claude", "settings.json"), "utf8"));
    const codex = JSON.parse(fs.readFileSync(path.join(home, ".codex", "hooks.json"), "utf8"));
    assert(JSON.stringify(claude.hooks.PreToolUse).includes("drylake-firewall"), "no Claude PreToolUse hook");
    assert(JSON.stringify(claude.hooks.PostToolUse).includes("drylake-firewall"), "no Claude PostToolUse hook");
    assert(JSON.stringify(codex.hooks.PreToolUse).includes("--client codex"), "no Codex hook");
    assert(fs.existsSync(path.join(home, ".drylake", "firewall", "drylake-firewall.js")), "hook script not installed");
    return claude.hooks.PreToolUse[claude.hooks.PreToolUse.length - 1].hooks[0].command;
  });

  await check("Agentic Firewall: the installed hook blocks rm -rf ~ and the extension sees it", async () => {
    const home = require("os").homedir();
    const cmd = JSON.parse(fs.readFileSync(path.join(home, ".claude", "settings.json"), "utf8")).hooks.PreToolUse.at(-1).hooks[0].command;
    const out = require("child_process").execSync(cmd, { input: JSON.stringify({ session_id: "e2e", cwd: ws, tool_name: "Bash", tool_input: { command: "rm -rf ~" } }), env: { ...process.env, USERPROFILE: home, HOME: home, ELECTRON_RUN_AS_NODE: "" }, encoding: "utf8" });
    const decision = JSON.parse(out).hookSpecificOutput.permissionDecision;
    assert(decision === "deny", `decision ${decision}`);
    await waitFor(() => api.firewall.snapshot().today.blocked >= 1, 8000, "firewall event in the extension");
    return `deny; extension shows ${api.firewall.snapshot().today.blocked} blocked`;
  });

  await check("Enterprise: firewall blocks reach the org audit log", async () => {
    await api.audit.flush();
    const s = await (await fetch(`${MOCK}/__state`)).json();
    assert(s.events.some((e) => e.action === "firewall.blocked"), `no firewall.blocked event (${[...new Set(s.events.map((e) => e.action))].join(",")})`);
    assert(s.events.some((e) => e.action === "firewall.enabled"), "no firewall.enabled event");
  });

  await check("Agentic Firewall: turning off removes only DryLake's hooks", async () => {
    const home = require("os").homedir();
    await api.firewall.turnOff();
    const claude = JSON.parse(fs.readFileSync(path.join(home, ".claude", "settings.json"), "utf8"));
    assert(!JSON.stringify(claude).includes("drylake-firewall"), "hook still present");
  });

  await check("Security Vibe Check: finds missing RLS and a public secret", async () => {
    fs.mkdirSync(path.join(ws, "supabase", "migrations"), { recursive: true });
    fs.writeFileSync(path.join(ws, "supabase", "migrations", "001.sql"), "create table public.profiles (id uuid primary key, email text);\n");
    fs.writeFileSync(path.join(ws, ".env.local"), "NEXT_PUBLIC_STRIPE_SECRET_KEY=placeholder_value_for_test\n");
    await api.doVibeCheck();
    const v = api.getVibe();
    assert(v && typeof v.score === "number", "no vibe result");
    const rules = v.findings.map((f) => f.ruleId);
    assert(rules.includes("vibe.rls-missing"), `rules: ${rules.join(",")}`);
    assert(rules.includes("vibe.public-env-secret"), `rules: ${rules.join(",")}`);
    return `score ${v.score} · ${v.verdict} · ${v.findings.length} findings`;
  });

  await check("Post-quantum connection: the extension talks to DryLake over ML-KEM hybrid TLS", async () => {
    // A copy of the real API client pointed at production, without the user's token, so the signed-in session is untouched.
    const client = Object.create(api.account.api);
    Object.defineProperty(client, "baseUrl", { get: () => "https://drylake.xupracorp.com" });
    client.setToken(undefined);
    let status = 0;
    try {
      await client.request("GET", "/api/v1/extension/account");
    } catch (e) {
      status = e.status;
    }
    assert(status === 401, `expected 401 without a token, got ${status}`);
    assert(client.postQuantum, `key exchange was ${client.keyExchange}`);
    return `${client.keyExchange} · unauthenticated call refused (401)`;
  });

  await check("Quantum-Safe Check: finds RSA, ECDH and a short RSA key", async () => {
    fs.mkdirSync(path.join(ws, "src", "crypto"), { recursive: true });
    fs.writeFileSync(path.join(ws, "src", "crypto", "keys.ts"), 'import crypto from "node:crypto";\nexport const kp = crypto.generateKeyPairSync("rsa", { modulusLength: 1024 });\nexport const ecdh = crypto.createECDH("prime256v1");\n');
    await api.doQuantumCheck();
    const q = api.getQuantum();
    assert(q && typeof q.score === "number", "no quantum result");
    const rules = q.findings.map((f) => f.ruleId);
    for (const r of ["quantum.rsa", "quantum.key-exchange", "quantum.rsa-short-key"]) assert(rules.includes(r), `rules: ${rules.join(",")}`);
    assert(q.inventory.some((i) => i.algorithm === "RSA"), "no RSA in inventory");
    return `${q.verdict} · ${q.findings.length} findings · ${q.inventory.map((i) => i.algorithm).join(", ")}`;
  });

  await check("Export report writes Markdown + JSON", async () => {
    await api.exportReport();
    const dir = path.join(ws, ".drylake", "reports");
    const files = fs.readdirSync(dir);
    assert(files.some((f) => f.endsWith(".md")) && files.some((f) => f.endsWith(".json")), files.join(","));
    const md = fs.readFileSync(path.join(dir, files.find((f) => f.endsWith(".md"))), "utf8");
    assert(!/sk_live_[A-Za-z0-9]{20}/.test(md), "secret in report");
  });

  await check("Sign out gates scanning again", async () => {
    await api.account.signOut(false);
    assert(!api.account.signedIn, "still signed in");
  });

  fs.writeFileSync(process.env.DRYLAKE_RESULTS_FILE, JSON.stringify(results, null, 2));
  const failed = results.filter((r) => !r.ok);
  if (failed.length) throw new Error(`${failed.length} checks failed`);
};

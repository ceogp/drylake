// Live test: the real extension against https://drylake.xupracorp.com with a real account.
// The browser approval is done by a separate automation that watches DRYLAKE_TEST_CONNECT_URL_FILE.
const vscode = require("vscode");
const fs = require("fs");
const path = require("path");

const results = [];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function check(name, fn) {
  try {
    results.push({ name, ok: true, detail: (await fn()) ?? "" });
  } catch (error) {
    results.push({ name, ok: false, detail: String(error && error.message || error) });
  }
}
const assert = (c, m) => { if (!c) throw new Error(m); };

exports.run = async function run() {
  const ws = vscode.workspace.workspaceFolders[0].uri.fsPath;
  await vscode.workspace.getConfiguration("drylake").update("apiBaseUrl", "https://drylake.xupracorp.com", vscode.ConfigurationTarget.Workspace);
  const api = await vscode.extensions.getExtension("xupracorp.drylake").activate();

  await check("Live sign-in: browser approval → token from drylake.xupracorp.com", async () => {
    assert(api.account.api.baseUrl === "https://drylake.xupracorp.com", `base ${api.account.api.baseUrl}`);
    const ok = await api.account.signIn();
    assert(ok && api.account.signedIn, "not signed in");
    return `${api.account.account.email} · plan ${api.account.plan} · org ${api.account.account.organization}`;
  });

  await check("Live account endpoint returns the plan", async () => {
    const acc = await api.account.refresh();
    assert(acc.signedIn && acc.email, "refresh failed");
    return `tier ${acc.tier} → ${acc.plan}`;
  });

  await check("Scans run for the signed-in account", async () => {
    await api.runCode("workspace");
    await api.runMcp(false);
    await api.runAgent(false);
    return `code ${api.store.code.findings.length} · mcp ${api.store.mcp.findings.length} · agent ${api.store.agent.findings.length}`;
  });

  await check("Fix with my AI works on Free", async () => {
    const f = api.store.code.findings.find((x) => x.ruleId === "js.command-injection");
    await api.doFixMine(f.id);
    const text = await vscode.env.clipboard.readText();
    assert(text.includes("Fix a security issue found by DryLake"), "no prompt");
  });

  await check("Live server enforces Pro for DryLake AI fixes", async () => {
    // Call the live endpoint directly with the real token, as the extension would on Pro.
    let status = 0;
    let message = "";
    try {
      await api.account.api.request("POST", "/api/v1/review/fix", {
        finding: { ruleId: "js.command-injection", title: "Shell command built from variables", severity: "critical", message: "x", fix: "y", tab: "code" },
        file: { path: "src/api/users.ts", language: "js" },
        window: { startLine: 1, endLine: 1, code: "exec(`ls ${dir}`)" },
        focusLine: 1,
      });
      status = 200;
    } catch (e) {
      status = e.status;
      message = e.message;
    }
    if (api.account.plan === "free") assert(status === 403, `expected 403 on Free, got ${status} ${message}`);
    else assert(status === 200, `expected 200 on paid plan, got ${status} ${message}`);
    return `HTTP ${status}${message ? ` — ${message}` : ""}`;
  });

  await check("Live audit endpoint is Enterprise-only", async () => {
    let status = 0;
    try {
      await api.account.api.request("POST", "/api/v1/security/audit", { events: [{ action: "scan.completed", entityId: "code", metadata: { test: true } }] });
      status = 200;
    } catch (e) {
      status = e.status;
    }
    assert(api.account.plan === "enterprise" ? status === 200 : status === 403, `got ${status}`);
    return `HTTP ${status}`;
  });

  await check("Sign out", async () => {
    await api.account.signOut(false);
    assert(!api.account.signedIn, "still signed in");
  });

  fs.writeFileSync(process.env.DRYLAKE_RESULTS_FILE, JSON.stringify(results, null, 2));
};

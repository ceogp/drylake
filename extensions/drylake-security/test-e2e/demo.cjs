// Recorded, narrated product demo. Runs inside a real VS Code instance and drives the real extension.
// Records the primary screen with ffmpeg; writes a timeline so narration can be laid over afterwards.
const vscode = require("vscode");
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

const OUT = process.env.DRYLAKE_DEMO_DIR;
const durations = JSON.parse(fs.readFileSync(path.join(OUT, "durations.json"), "utf8"));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const timeline = [];
let t0 = 0;

/** Moves this VS Code window to exactly 0,0 1920x1080 so only the editor is recorded (no desktop/taskbar). */
function pinWindow() {
  const exe = process.execPath.replace(/'/g, "''");
  const ps = `
Add-Type @"
using System; using System.Runtime.InteropServices;
public static class W { [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
[DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h); }
"@
$p = Get-Process -Name Code -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq '${exe}' -and $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $p) { Write-Output 'NOWINDOW'; exit 1 }
[W]::ShowWindow($p.MainWindowHandle, 9) | Out-Null
[W]::SetWindowPos($p.MainWindowHandle, [IntPtr](-1), -8, 0, ${Number(process.env.REC_W || 1920) + 16}, ${Number(process.env.REC_H || 1080) + 8}, 0x0040) | Out-Null
[W]::SetForegroundWindow($p.MainWindowHandle) | Out-Null
Write-Output 'PINNED'`;
  const r = require("child_process").spawnSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps], { encoding: "utf8" });
  fs.writeFileSync(path.join(OUT, "pin.log"), `${r.stdout}\n${r.stderr}`);
  return /PINNED/.test(r.stdout);
}

function startRecording() {
  const file = path.join(OUT, "raw.mp4");
  try { fs.unlinkSync(file); } catch { /* none */ }
  const ff = spawn(process.env.FFMPEG, [
    "-y", "-f", "gdigrab", "-framerate", "30", "-draw_mouse", "0",
    "-offset_x", process.env.REC_X || "0", "-offset_y", process.env.REC_Y || "0",
    "-video_size", `${process.env.REC_W || 1920}x${process.env.REC_H || 1080}`,
    "-i", "desktop", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "16", "-pix_fmt", "yuv420p", file,
  ], { stdio: ["pipe", "ignore", "ignore"] });
  t0 = Date.now();
  return ff;
}

/** Runs a scene: narration line `id` plays from the scene start; scene lasts at least the line + a short pause. */
async function scene(id, actions) {
  const start = (Date.now() - t0) / 1000;
  timeline.push({ id, start });
  const minMs = Math.round((durations[id] ?? 4) * 1000) + 700;
  await Promise.all([actions().catch((e) => fs.appendFileSync(path.join(OUT, "demo-errors.log"), `${id}: ${e && e.stack || e}\n`)), wait(minMs)]);
}

async function until(cond, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await cond()) return true;
    await wait(150);
  }
  return false;
}

exports.run = async function run() {
  const ws = vscode.workspace.workspaceFolders[0].uri.fsPath;
  const ext = vscode.extensions.getExtension("xupracorp.drylake");
  const api = await ext.activate();
  const ui = (cmd) => api.dashboard.demo(cmd);
  const serverKey = (name) => api.store.mcp.servers.find((s) => s.config.name === name).config.key;
  try { fs.unlinkSync(path.join(ws, "mcp", ".poisoned")); } catch { /* none */ }

  // Set the stage before recording starts.
  await vscode.commands.executeCommand("workbench.action.closeAllEditors");
  await vscode.commands.executeCommand("workbench.view.extension.drylake");
  await vscode.commands.executeCommand("drylake.openDashboard");
  await vscode.commands.executeCommand("workbench.action.closePanel");
  await vscode.commands.executeCommand("workbench.action.closeAuxiliaryBar").then(undefined, () => undefined);
  await vscode.commands.executeCommand("notifications.clearAll").then(undefined, () => undefined);
  // Never record unless the window is pinned over the capture area; otherwise the desktop would be filmed.
  if (!pinWindow()) throw new Error("Could not pin the VS Code window; refusing to record the desktop.");
  await wait(2500);

  const ff = startRecording();
  await wait(1200);

  await scene("intro", async () => {
    await wait(durations.intro * 1000 - 1800);
    await ui({ action: "move", selector: "button", text: "Create free account" });
  });

  await scene("signin", async () => {
    await ui({ action: "click", selector: "button", text: "Create free account" });
    await until(() => api.account.signedIn, 15000);
  });

  await scene("scan", async () => {
    await wait(1500);
    await ui({ action: "click", selector: "button", text: "Scan everything" });
    await wait(800);
    await until(() => api.store.code && api.store.mcp && api.store.agent && !api.store.busy.code && !api.store.busy.mcp && !api.store.busy.agent, 60000);
  });

  await scene("code", async () => {
    await wait(1500);
    await ui({ action: "scroll", selector: ".filters" });
    await wait(2200);
    await ui({ action: "click", selector: ".frow", text: "Shell command built from variables" });
    await wait(6000);
    await ui({ action: "scroll", selector: ".ghead", text: "session.ts" });
  });

  const usersUri = vscode.Uri.file(path.join(ws, "src", "api", "users.ts"));
  await scene("editor", async () => {
    const doc = await vscode.workspace.openTextDocument(usersUri);
    const ed = await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside });
    const line = doc.getText().split(/\r?\n/).findIndex((l) => l.includes("exec(`tar")) ;
    const pos = new vscode.Position(line, 4);
    ed.selection = new vscode.Selection(pos, pos);
    ed.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenter);
    await vscode.commands.executeCommand("workbench.actions.view.problems");
    await wait(1800);
    await vscode.commands.executeCommand("editor.action.quickFix");
    await wait(3500);
    await vscode.commands.executeCommand("hideCodeActionWidget").then(undefined, () => undefined);
    await vscode.commands.executeCommand("workbench.action.closePanel");
  });

  await scene("aifix", async () => {
    const f = api.store.code.findings.find((x) => x.ruleId === "js.command-injection");
    await api.doFixAi(f.id, { autoApplyAfterMs: 5500 });
    const doc = await vscode.workspace.openTextDocument(usersUri);
    await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Two });
  });

  await scene("myai", async () => {
    const f = api.store.code.findings.find((x) => x.ruleId === "secret.stripe-live");
    await ui({ action: "scroll", selector: ".ghead", text: "session.ts" });
    await wait(900);
    await ui({ action: "click", selector: ".frow", text: "Stripe live key" });
    await wait(1600);
    await ui({ action: "press", selector: ".finding.open button[data-a='fixMine']" });
    await api.doFixMine(f.id);
    const content = await vscode.env.clipboard.readText();
    const promptFile = path.join(ws, ".drylake", "fix-prompts", "stripe-key-prompt.md");
    fs.mkdirSync(path.dirname(promptFile), { recursive: true });
    fs.writeFileSync(promptFile, content);
    const doc = await vscode.workspace.openTextDocument(promptFile);
    await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Two, preview: true });
  });

  await scene("mcp", async () => {
    await vscode.commands.executeCommand("workbench.action.closeEditorsInOtherGroups");
    await api.dashboard.show("mcp");
    await wait(600);
    await ui({ action: "click", selector: ".tab", text: "MCP Security" });
    await wait(1200);
    await ui({ action: "scroll", selector: ".section h2", text: "Servers" });
    await wait(5500);
    await ui({ action: "move", selector: ".server .name", text: "filesystem" });
  });

  await scene("inspect", async () => {
    await ui({ action: "press", selector: "button[data-a='inspect'][data-key$='notes-helper']" });
    await api.inspect(serverKey("notes-helper"), { skipConfirm: true });
    await wait(2200);
    await ui({ action: "click", selector: "button[data-a='approve'][data-key$='notes-helper']" });
  });

  await scene("rugpull", async () => {
    await wait(4200);
    fs.writeFileSync(path.join(ws, "mcp", ".poisoned"), "1");
    await ui({ action: "press", selector: "button[data-a='inspect'][data-key$='notes-helper']" });
    await api.inspect(serverKey("notes-helper"), { skipConfirm: true });
    await wait(3500);
    await ui({ action: "scroll", selector: ".section h2", text: "Findings" });
    await wait(1200);
    await ui({ action: "click", selector: ".frow", text: "changed after you approved" });
  });

  await scene("agent", async () => {
    await ui({ action: "click", selector: ".tab", text: "Agent Security" });
    await wait(1500);
    await ui({ action: "scroll", selector: ".grid3" });
    await wait(4000);
    await ui({ action: "click", selector: ".frow", text: "permission checks are off" });
  });

  await scene("seal", async () => {
    await ui({ action: "scroll", selector: ".section h2", text: "Secrets" });
    await wait(2500);
    await ui({ action: "click", selector: "button[data-a='seal'][data-name='STRIPE_SECRET_KEY']" });
    await wait(2500);
    const doc = await vscode.workspace.openTextDocument(path.join(ws, ".env"));
    await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside, preview: true });
  });

  await scene("outro", async () => {
    await vscode.commands.executeCommand("workbench.action.closeEditorsInOtherGroups");
    await api.dashboard.show("agent");
    await wait(800);
    await ui({ action: "scroll", selector: ".section h2", text: "Plans" });
  });

  await wait(1500);
  ff.stdin.write("q");
  await new Promise((r) => ff.on("exit", r));
  fs.writeFileSync(path.join(OUT, "timeline.json"), JSON.stringify(timeline, null, 2));
};

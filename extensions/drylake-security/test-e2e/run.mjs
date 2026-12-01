// End-to-end run in a real VS Code instance (separate profile, fake home folder, local test server).
// Usage: node test-e2e/run.mjs [test|demo]
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { makeFixture } from "./make-fixture.mjs";
import { startMockServer } from "./mock-server.mjs";

const mode = ["demo", "prod"].includes(process.argv[2]) ? process.argv[2] : "test";
const root = process.env.DRYLAKE_E2E_ROOT || "C:\\demo";
const extDir = path.resolve(import.meta.dirname, "..");
const code = process.env.VSCODE_EXE || path.join(process.env.LOCALAPPDATA, "Programs", "Microsoft VS Code", "Code.exe");
if (!existsSync(code)) throw new Error(`VS Code not found at ${code}`);

const { ws, home } = makeFixture(root);
const userData = path.join(root, "vscode-data");
const extensionsDir = path.join(root, "vscode-ext");
rmSync(userData, { recursive: true, force: true });
mkdirSync(path.join(userData, "User"), { recursive: true });
writeFileSync(path.join(userData, "User", "settings.json"), JSON.stringify({
  "window.newWindowDimensions": "maximized",
  "window.zoomLevel": mode === "demo" ? 0.5 : 0,
  "window.restoreWindows": "none",
  "window.commandCenter": false,
  "workbench.colorTheme": "Default Dark Modern",
  "workbench.startupEditor": "none",
  "workbench.tips.enabled": false,
  "workbench.layoutControl.enabled": false,
  "chat.disableAIFeatures": true,
  "workbench.secondarySideBar.defaultVisibility": "hidden",
  "update.mode": "none",
  "telemetry.telemetryLevel": "off",
  "extensions.ignoreRecommendations": true,
  "editor.fontSize": 15,
  "editor.minimap.enabled": false,
}, null, 2));
const resultsFile = path.join(root, `results-${mode}.json`);
rmSync(resultsFile, { force: true });

const { server, state } = await startMockServer({ envFile: path.resolve(extDir, "..", "..", ".env"), approveAfterMs: mode === "demo" ? 3500 : 1500 });

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
Object.assign(env, {
  USERPROFILE: home,
  HOME: home,
  APPDATA: path.join(home, "AppData", "Roaming"),
  DRYLAKE_TEST_NO_BROWSER: "1",
  DRYLAKE_E2E: "1",
  DRYLAKE_RESULTS_FILE: resultsFile,
  DRYLAKE_E2E_MODE: mode,
  DRYLAKE_DEMO_DIR: path.join(root, "demo-out"),
  DRYLAKE_TEST_CONNECT_URL_FILE: path.join(root, "connect-url.txt"),
});

const args = [
  ws,
  `--extensionDevelopmentPath=${extDir}`,
  `--extensionTestsPath=${path.join(extDir, "test-e2e", mode === "demo" ? "demo.cjs" : mode === "prod" ? "prod.cjs" : "suite.cjs")}`,
  `--user-data-dir=${userData}`,
  `--extensions-dir=${extensionsDir}`,
  // Test mode disables other extensions; the demo uses an empty extensions folder instead (no "disabled" banner).
  ...(mode === "demo" ? [] : ["--disable-extensions"]),
  "--disable-workspace-trust",
  "--skip-welcome",
  "--skip-release-notes",
  "--disable-gpu-sandbox",
  "--new-window",
];
console.log(`Launching VS Code (${mode})…`);
const child = spawn(code, args, { env, stdio: "inherit" });
const exitCode = await new Promise((resolve) => child.on("exit", resolve));
server.close();

if (existsSync(resultsFile)) {
  const results = JSON.parse(readFileSync(resultsFile, "utf8"));
  for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.detail ? `  —  ${String(r.detail).split("\n")[0].slice(0, 160)}` : ""}`);
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} passed · AI fixes generated: ${state.fixes} · audit events: ${state.events.length}`);
  process.exit(failed ? 1 : 0);
}
console.log(`No results file (VS Code exit ${exitCode}).`);
process.exit(1);

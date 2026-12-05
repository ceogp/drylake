// Live post-quantum connection test: `npm run test:pq`
// 1) drylake.xupracorp.com negotiates hybrid ML-KEM-768 + X25519 (X25519MLKEM768).
// 2) Inside VS Code's own runtime, the extension's real API client (src/core/api.ts) connects with X25519MLKEM768.
//    Uses the installed VS Code, or VSCODE_EXE=path\to\Code.exe (e.g. a portable build while VS Code updates).
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import tls from "node:tls";
import * as esbuild from "esbuild";

const HOST = process.env.DRYLAKE_HOST || "drylake.xupracorp.com";
const root = path.resolve(import.meta.dirname, "..");
let failed = 0;
const pass = (name, detail) => console.log(`PASS  ${name}  —  ${detail}`);
const fail = (name, detail) => { failed++; console.log(`FAIL  ${name}  —  ${detail}`); };

// 1) Server side.
const group = await new Promise((resolve) => {
  const s = tls.connect({ host: HOST, port: 443, servername: HOST, ecdhCurve: "X25519MLKEM768" }, () => {
    const name = s.getEphemeralKeyInfo().name;
    s.end();
    resolve(name);
  });
  s.on("error", (e) => resolve(`error: ${e.message}`));
  s.setTimeout(15000, () => { s.destroy(); resolve("timeout"); });
});
if (/MLKEM/i.test(String(group))) pass(`${HOST} offers post-quantum TLS`, `${group} (node ${process.version}, OpenSSL ${process.versions.openssl})`);
else fail(`${HOST} offers post-quantum TLS`, String(group));

// 2) Extension side, in VS Code's runtime, through the extension's own Api.request().
const code = process.env.VSCODE_EXE || [
  path.join(process.env.LOCALAPPDATA ?? "", "Programs", "Microsoft VS Code", "Code.exe"),
  "/Applications/Visual Studio Code.app/Contents/MacOS/Electron",
  "/usr/share/code/code",
].find((p) => existsSync(p));
if (!code) {
  fail("extension connects post-quantum", "VS Code not found; set VSCODE_EXE");
} else {
  const work = path.join(os.tmpdir(), "drylake-pq-test");
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  // Stub just enough of the vscode API for Api to run outside the editor.
  writeFileSync(path.join(work, "vscode-stub.js"), `module.exports = { workspace: { getConfiguration: (s) => ({ get: (k, d) => (s === "drylake" && k === "apiBaseUrl" ? "https://${HOST}" : d) }) }, Uri: { parse: (u) => u } };`);
  writeFileSync(path.join(work, "probe.ts"), `
    import { Api } from ${JSON.stringify(path.join(root, "src", "core", "api.ts").replace(/\\/g, "/"))};
    const api = new Api();
    api.request("GET", "/api/v1/extension/account").then(
      () => console.log(JSON.stringify({ status: 200, keyExchange: api.keyExchange, postQuantum: api.postQuantum })),
      (e) => console.log(JSON.stringify({ status: e.status, keyExchange: api.keyExchange, postQuantum: api.postQuantum })),
    );`);
  await esbuild.build({ entryPoints: [path.join(work, "probe.ts")], bundle: true, platform: "node", format: "cjs", outfile: path.join(work, "probe.cjs"), alias: { vscode: path.join(work, "vscode-stub.js") }, logLevel: "warning" });
  const r = spawnSync(code, [path.join(work, "probe.cjs")], { env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" }, encoding: "utf8", timeout: 60_000 });
  const line = (r.stdout || "").trim().split("\n").pop() || "";
  try {
    const out = JSON.parse(line);
    if (out.postQuantum && out.status === 401) pass("extension connects post-quantum (VS Code runtime)", `${out.keyExchange}; unauthenticated request refused (401)`);
    else fail("extension connects post-quantum (VS Code runtime)", line);
  } catch {
    fail("extension connects post-quantum (VS Code runtime)", (r.stderr || r.stdout || "no output").slice(0, 400));
  }
  rmSync(work, { recursive: true, force: true });
}

console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);

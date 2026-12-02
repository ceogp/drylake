// Renders the real webview UI with sample scan data and saves PNG screenshots
// for the Marketplace README and the website. Needs Edge or Chrome installed.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import * as esbuild from "esbuild";

const root = path.resolve(import.meta.dirname, "..");
const outDir = path.join(root, "media", "screens");
mkdirSync(outDir, { recursive: true });

// 1) Build the sample state with the real scanners.
await esbuild.build({ entryPoints: [path.join(root, "scripts", "preview", "state.ts")], bundle: true, platform: "node", format: "cjs", outfile: path.join(root, ".preview", "state.cjs"), logLevel: "warning" });
const gen = spawnSync(process.execPath, [path.join(root, ".preview", "state.cjs")], { stdio: "inherit" });
if (gen.status !== 0) process.exit(gen.status ?? 1);

// 2) Screenshot each view.
const browsers = [
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
];
const browser = browsers.find((b) => existsSync(b));
if (!browser) {
  console.error("No Edge/Chrome found.");
  process.exit(1);
}
const page = pathToFileURL(path.join(root, "scripts", "preview", "preview.html")).toString();
const shots = [
  { name: "code-review", query: "view=code&open=0", size: "1400,1500" },
  { name: "mcp-security", query: "view=mcp&open=0", size: "1400,1900" },
  { name: "agent-security", query: "view=agent&open=0", size: "1400,2100" },
  { name: "sign-up", query: "view=gate", size: "1400,1100" },
  { name: "sidebar", query: "view=sidebar", size: "320,720" },
  { name: "agent-learning", query: "view=agentpanel", size: "1400,1100" },
  { name: "firewall-vibe", query: "view=guard&open=", size: "1400,1500" },
  { name: "firewall-off", query: "view=firewallOff", size: "1400,900" },
];
for (const s of shots) {
  const file = path.join(outDir, `${s.name}.png`);
  const r = spawnSync(browser, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--allow-file-access-from-files", "--force-device-scale-factor=1", `--window-size=${s.size}`, "--virtual-time-budget=4000", `--screenshot=${file}`, `${page}?${s.query}`], { stdio: "ignore", timeout: 60_000 });
  console.log(`${r.status === 0 && existsSync(file) ? "ok  " : "FAIL"} ${s.name}.png`);
}

// 3) Cropped "card" versions for the website and README (top of each view, below the hero).
const sharp = (await import("sharp")).default;
const crops = [
  { name: "code-review", top: 290, height: 820 },
  { name: "mcp-security", top: 290, height: 900 },
  { name: "agent-security", top: 280, height: 900 },
  { name: "firewall-vibe", top: 285, height: 525 },
];
for (const c of crops) {
  const src = path.join(outDir, `${c.name}.png`);
  if (!existsSync(src)) continue;
  await sharp(src).extract({ left: 0, top: c.top, width: 1400, height: c.height }).toFile(path.join(outDir, `${c.name}-card.png`));
  console.log(`ok   ${c.name}-card.png`);
}
// Side-by-side halves of the firewall/vibe row.
const fv = path.join(outDir, "firewall-vibe.png");
if (existsSync(fv)) {
  await sharp(fv).extract({ left: 56, top: 285, width: 645, height: 525 }).toFile(path.join(outDir, "firewall-card.png"));
  await sharp(fv).extract({ left: 699, top: 285, width: 645, height: 525 }).toFile(path.join(outDir, "vibe-card.png"));
  console.log("ok   firewall-card.png, vibe-card.png");
}
await sharp(path.join(outDir, "code-review.png")).extract({ left: 0, top: 0, width: 1400, height: 300 }).toFile(path.join(outDir, "hero.png"));
await sharp(path.join(outDir, "agent-learning.png")).extract({ left: 0, top: 285, width: 1400, height: 520 }).toFile(path.join(outDir, "agent-learning-card.png"));
console.log("ok   agent-learning-card.png");
console.log("ok   hero.png");

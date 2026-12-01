// Builds the DryLake product walkthrough video (MP4) and a highlights GIF
// from the real webview UI rendered with sample scan data.
// Needs Edge/Chrome and ffmpeg (set FFMPEG=path\to\ffmpeg.exe if it is not on PATH).
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import * as esbuild from "esbuild";

const root = path.resolve(import.meta.dirname, "..");
const ffmpeg = process.env.FFMPEG || "ffmpeg";
const work = path.join(root, ".preview", "video");
const outDir = path.join(root, "media", "video");
rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
mkdirSync(outDir, { recursive: true });

await esbuild.build({ entryPoints: [path.join(root, "scripts", "preview", "state.ts")], bundle: true, platform: "node", format: "cjs", outfile: path.join(root, ".preview", "state.cjs"), logLevel: "warning" });
if (spawnSync(process.execPath, [path.join(root, ".preview", "state.cjs")], { stdio: "inherit" }).status !== 0) process.exit(1);

const browser = [
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
].find((b) => existsSync(b));
if (!browser) throw new Error("No Edge/Chrome found");

const app = (q) => `${pathToFileURL(path.join(root, "scripts", "preview", "preview.html"))}?${q}`;
const scene = (q) => `${pathToFileURL(path.join(root, "scripts", "preview", "scenes.html"))}?${q}`;
const cap = (s) => `&caption=${encodeURIComponent(s)}`;

// [url, seconds, zoom focus x, y (0..1), zoom-in?]
const SCENES = [
  [scene("scene=title"), 4.0, 0.5, 0.5],
  [app("view=gate" + cap("Create a *free account*, then everything scans in your editor|Free · Pro $10 · Enterprise $40")), 4.5, 0.5, 0.35],
  [app("view=scanning" + cap("One click: *Scan everything*|Code, MCP servers, and agent settings in one pass")), 4.0, 0.5, 0.3],
  [app("view=code" + cap("One security score across *code, MCP servers and agents*")), 4.5, 0.35, 0.25],
  [app("view=code&open=0&scroll=640" + cap("*60+ rules*: injection, secrets, crypto, XSS, SSRF, CI/CD|Findings update every time you save")), 5.0, 0.4, 0.4],
  [scene("scene=editor" + cap("Squiggles, the Problems panel and *one-click quick fixes*")), 5.0, 0.6, 0.35],
  [scene("scene=prompt" + cap("Free: *Fix with my AI*|A redacted fix prompt for Claude Code, Cursor, or Copilot")), 5.0, 0.4, 0.4],
  [scene("scene=diff" + cap("Pro: *DryLake AI writes the patch*|You approve the diff before anything changes")), 5.0, 0.5, 0.45],
  [app("view=mcp&h2=Servers" + cap("Every MCP server across *8 clients*|Unpinned packages · plaintext keys · no-auth remotes · whole-disk access")), 5.0, 0.4, 0.4],
  [app("view=mcp&h2=Servers" + cap("Approved tool changed? *Critical alert*|Tool pinning catches rug-pull attacks")), 4.5, 0.82, 0.35],
  [app("view=mcp&open=0&h2=Findings" + cap("Live tool inspection finds *tool poisoning* and shadowing")), 5.0, 0.4, 0.35],
  [app("view=agent&scroll=300" + cap("Claude bypass mode · Codex no-sandbox · *poisoned rules files*")), 5.0, 0.4, 0.35],
  [app("view=agent&h2=Secrets" + cap("Secrets in reach of your agents. *Seal* them into a local vault")), 4.5, 0.5, 0.35],
  [app("view=agent&h2=Exposure" + cap("Extension access, deploy surface and the *connection map*")), 4.5, 0.5, 0.45],
  [scene("scene=audit" + cap("Enterprise: *organization audit log* with CSV / JSON export")), 5.0, 0.5, 0.45],
  [scene("scene=end"), 5.0, 0.5, 0.5],
];

const FPS = 30;
const XF = 0.6;
const clips = [];
for (const [i, [url, secs, fx, fy]] of SCENES.entries()) {
  const png = path.join(work, `s${String(i).padStart(2, "0")}.png`);
  spawnSync(browser, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--allow-file-access-from-files", "--force-device-scale-factor=1.2", "--window-size=1600,900", "--virtual-time-budget=5000", `--screenshot=${png}`, url], { stdio: "ignore", timeout: 90_000 });
  if (!existsSync(png)) throw new Error(`Screenshot failed: ${url}`);
  const clip = path.join(work, `s${String(i).padStart(2, "0")}.mp4`);
  const frames = Math.round(secs * FPS);
  // Slow push-in toward the focus point. Upscale first so zoompan does not jitter.
  const z = `min(1+0.07*on/${frames},1.07)`;
  const vf = [
    "scale=3840:2160:flags=lanczos",
    `zoompan=z='${z}':x='(iw-iw/zoom)*${fx}':y='(ih-ih/zoom)*${fy}':d=${frames}:s=1920x1080:fps=${FPS}`,
    "format=yuv420p",
  ].join(",");
  const r = spawnSync(ffmpeg, ["-v", "error", "-y", "-loop", "1", "-i", png, "-vf", vf, "-frames:v", String(frames), "-c:v", "libx264", "-preset", "medium", "-crf", "18", clip], { stdio: "inherit" });
  if (r.status !== 0) throw new Error(`ffmpeg clip failed for scene ${i}`);
  clips.push({ clip, secs });
  console.log(`scene ${i + 1}/${SCENES.length}`);
}

// Crossfade all clips together.
const inputs = clips.flatMap((c) => ["-i", c.clip]);
let filter = "";
let last = "[0:v]";
let offset = 0;
for (let i = 1; i < clips.length; i++) {
  offset += clips[i - 1].secs - XF;
  const out = i === clips.length - 1 ? "[v]" : `[x${i}]`;
  filter += `${last}[${i}:v]xfade=transition=fade:duration=${XF}:offset=${offset.toFixed(3)}${out};`;
  last = out;
}
const mp4 = path.join(outDir, "drylake-product-tour.mp4");
let r = spawnSync(ffmpeg, ["-v", "error", "-y", ...inputs, "-filter_complex", filter.slice(0, -1), "-map", "[v]", "-c:v", "libx264", "-preset", "slow", "-crf", "21", "-pix_fmt", "yuv420p", "-movflags", "+faststart", mp4], { stdio: "inherit" });
if (r.status !== 0) throw new Error("ffmpeg concat failed");
console.log(`ok   ${mp4}`);

// Poster frame.
spawnSync(ffmpeg, ["-v", "error", "-y", "-ss", "14", "-i", mp4, "-frames:v", "1", "-q:v", "3", path.join(outDir, "drylake-product-tour-poster.jpg")], { stdio: "inherit" });

// Highlights GIF (score → findings → MCP rug pull → agent), small enough for a README.
const gif = path.join(outDir, "drylake-tour.gif");
const palette = path.join(work, "palette.png");
const cut = ["-ss", "12.5", "-t", "30"];
const gvf = "fps=5,scale=800:-1:flags=lanczos";
spawnSync(ffmpeg, ["-v", "error", "-y", ...cut, "-i", mp4, "-vf", `${gvf},palettegen=max_colors=96:stats_mode=diff`, palette], { stdio: "inherit" });
r = spawnSync(ffmpeg, ["-v", "error", "-y", ...cut, "-i", mp4, "-i", palette, "-lavfi", `${gvf}[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`, gif], { stdio: "inherit" });
console.log(`${r.status === 0 ? "ok  " : "FAIL"} ${gif}`);

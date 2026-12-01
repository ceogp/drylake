// Renders each narration line with edge-tts (Aria) and records its duration.
// Env: EDGE_TTS=path to edge-tts.exe, FFPROBE=path to ffprobe.exe. Output: <outDir>/narration/*.mp3 + durations.json
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const outDir = process.argv[2] || "C:\\demo\\demo-out";
const dir = path.join(outDir, "narration");
mkdirSync(dir, { recursive: true });
const lines = JSON.parse(readFileSync(path.join(import.meta.dirname, "narration.json"), "utf8"));
const voice = process.env.TTS_VOICE || "en-US-AriaNeural";
const durations = {};
for (const line of lines) {
  const file = path.join(dir, `${line.id}.mp3`);
  const r = spawnSync(process.env.EDGE_TTS, ["--voice", voice, "--rate=+4%", "--text", line.text, "--write-media", file], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`TTS failed for ${line.id}: ${r.stderr}`);
  const probe = spawnSync(process.env.FFPROBE, ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file], { encoding: "utf8" });
  durations[line.id] = Number(probe.stdout.trim());
  console.log(`${line.id.padEnd(8)} ${durations[line.id].toFixed(1)}s`);
}
writeFileSync(path.join(outDir, "durations.json"), JSON.stringify(durations, null, 2));
console.log(`total ${Object.values(durations).reduce((a, b) => a + b, 0).toFixed(0)}s`);

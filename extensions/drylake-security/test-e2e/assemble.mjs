// Turns the raw screen recording + narration clips into the final narrated demo video.
// Env: FFMPEG. Args: <demo-out dir> <end-card png> <output mp4>
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const [outDir = "C:\\demo\\demo-out", endCard, output] = process.argv.slice(2);
const timeline = JSON.parse(readFileSync(path.join(outDir, "timeline.json"), "utf8"));
const ffmpeg = process.env.FFMPEG;
const LATENCY = 0.25; // gdigrab starts a moment after the timeline clock
const END_SECONDS = 5;
const TITLE_BAR = 36; // VS Code title bar ("[Extension Development Host]") is cropped off

const probe = spawnSync(ffmpeg, ["-i", path.join(outDir, "raw.mp4")], { encoding: "utf8" });
const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(probe.stderr);
const rawSeconds = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
const total = rawSeconds + END_SECONDS;

const inputs = ["-i", path.join(outDir, "raw.mp4"), "-loop", "1", "-t", String(END_SECONDS), "-i", endCard];
const audioLabels = [];
let filter = `[0:v]crop=1920:${1080 - TITLE_BAR}:0:${TITLE_BAR},setsar=1,fps=30,format=yuv420p[v0];`;
filter += `[1:v]scale=1920:${1080 - TITLE_BAR},setsar=1,fps=30,format=yuv420p,fade=t=in:st=0:d=0.6[v1];`;
filter += `[v0][v1]concat=n=2:v=1:a=0[v];`;
timeline.forEach((scene, i) => {
  inputs.push("-i", path.join(outDir, "narration", `${scene.id}.mp3`));
  const ms = Math.max(0, Math.round((scene.start - LATENCY) * 1000));
  filter += `[${i + 2}:a]aresample=48000,adelay=${ms}|${ms}[a${i}];`;
  audioLabels.push(`[a${i}]`);
});
filter += `${audioLabels.join("")}amix=inputs=${audioLabels.length}:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11,apad[a]`;

const r = spawnSync(ffmpeg, [
  "-v", "error", "-y", ...inputs,
  "-filter_complex", filter,
  "-map", "[v]", "-map", "[a]",
  "-t", total.toFixed(2),
  "-c:v", "libx264", "-preset", "slow", "-crf", "20", "-pix_fmt", "yuv420p",
  "-c:a", "aac", "-b:a", "160k",
  "-movflags", "+faststart",
  output,
], { stdio: "inherit" });
if (r.status !== 0) process.exit(r.status ?? 1);
console.log(`ok ${output} (${total.toFixed(1)}s)`);

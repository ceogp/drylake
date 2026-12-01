// Bundle src/test/*.test.ts with esbuild and run them on node:test.
import { spawnSync } from "node:child_process";
import { readdirSync, rmSync } from "node:fs";
import path from "node:path";
import * as esbuild from "esbuild";

const root = path.resolve(import.meta.dirname, "..");
const outdir = path.join(root, ".test-dist");
rmSync(outdir, { recursive: true, force: true });

const tests = readdirSync(path.join(root, "src", "test")).filter((f) => f.endsWith(".test.ts")).map((f) => path.join(root, "src", "test", f));

await esbuild.build({
  entryPoints: tests,
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node20",
  outdir,
  external: ["vscode"],
  logLevel: "warning",
});

const files = readdirSync(outdir).filter((f) => f.endsWith(".js")).map((f) => path.join(outdir, f));
const result = spawnSync(process.execPath, ["--test", ...files], { stdio: "inherit" });
process.exit(result.status ?? 1);

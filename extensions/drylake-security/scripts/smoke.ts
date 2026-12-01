// Runs the pure scanners against a real folder and this machine's MCP/agent configs.
// Prints counts and redacted samples only. Usage: node .preview/smoke.cjs <folder>
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { analyzeText } from "../src/review/analyze";
import { LANGUAGE_BY_EXTENSION } from "../src/review/rules";
import { auditServer } from "../src/mcp/audit";
import { parseJsonc, serversFromCodexToml, serversFromJson, userConfigLocations } from "../src/mcp/configs";
import { claudeSettingsFindings, codexConfigFindings } from "../src/agent/checks";
import type { Finding } from "../src/core/findings";

const root = process.argv[2];
const SKIP = new Set(["node_modules", ".git", ".next", "dist", "build", "out", "coverage", ".venv", "venv", "__pycache__", "storage", ".drylake", ".preview", ".test-dist", "Official MCP Registry_files", "release", "reports", "tmp-screenshots"]);
const exts = new Set(Object.keys(LANGUAGE_BY_EXTENSION));

function walk(dir: string, out: string[]) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const p = path.join(dir, name);
    let st;
    try { st = statSync(p); } catch { continue; }
    if (st.isDirectory()) walk(p, out);
    else if ((exts.has(path.extname(name).toLowerCase()) || name === "Dockerfile") && st.size < 512 * 1024) out.push(p);
  }
}

const findings: Finding[] = [];
if (root) {
  const files: string[] = [];
  walk(root, files);
  for (const f of files) {
    const rel = path.relative(root, f).replace(/\\/g, "/");
    findings.push(...analyzeText(rel, readFileSync(f, "utf8")));
  }
  console.log(`\n== Code review: ${files.length} files, ${findings.length} findings`);
  const byRule = new Map<string, Finding[]>();
  for (const f of findings) byRule.set(f.ruleId, [...(byRule.get(f.ruleId) ?? []), f]);
  for (const [rule, list] of [...byRule.entries()].sort((a, b) => b[1].length - a[1].length)) {
    console.log(`${String(list.length).padStart(4)}  ${rule}`);
    for (const s of list.slice(0, 3)) console.log(`        ${s.file}:${s.line}  ${s.evidence?.slice(0, 110)}`);
  }
}

console.log("\n== MCP configs on this machine");
for (const loc of userConfigLocations()) {
  if (!existsSync(loc.path)) continue;
  try {
    const text = readFileSync(loc.path, "utf8");
    const servers = loc.format === "toml" ? serversFromCodexToml(text, { client: loc.client, configPath: loc.path, scope: loc.scope }) : serversFromJson(parseJsonc(text), { client: loc.client, configPath: loc.path, scope: loc.scope });
    console.log(`${loc.client.padEnd(14)} ${servers.length} servers  ${loc.path}`);
    for (const s of servers) {
      const { findings: f, risk } = auditServer(s);
      console.log(`   - ${s.name} [${s.transport}] pinned=${risk.pinned} caps=${risk.capabilities.join(",")} :: ${f.map((x) => `${x.severity}:${x.ruleId}`).join(", ") || "clean"}`);
    }
  } catch (e) {
    console.log(`${loc.client.padEnd(14)} PARSE ERROR ${loc.path}: ${(e as Error).message.slice(0, 80)}`);
  }
}

console.log("\n== Agent settings on this machine");
const claude = path.join(os.homedir(), ".claude", "settings.json");
if (existsSync(claude)) {
  const t = readFileSync(claude, "utf8");
  console.log(`Claude: ${claudeSettingsFindings(claude, parseJsonc(t), t).map((f) => `${f.severity}:${f.ruleId}`).join(", ") || "clean"}`);
}
const codex = path.join(os.homedir(), ".codex", "config.toml");
if (existsSync(codex)) console.log(`Codex: ${codexConfigFindings(codex, readFileSync(codex, "utf8")).map((f) => `${f.severity}:${f.ruleId}`).join(", ") || "clean"}`);

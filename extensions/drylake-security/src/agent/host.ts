import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import * as vscode from "vscode";

import type { Finding, Severity } from "../core/findings";
import type { AgentExtra, AgentResult } from "../core/store";
import { parseJsonc } from "../mcp/configs";
import { runSecurityScan, type GuardFinding } from "../scan/securityScanner";
import {
  claudeGlobalFindings,
  claudeSettingsFindings,
  codexConfigFindings,
  editorChatFindings,
  instructionFileFindings,
  isInstructionFile,
  scriptFlagFindings,
} from "./checks";

export const EDITOR_SETTINGS = "editor-settings://chat.tools";

async function readMaybe(p: string) {
  try {
    return await readFile(p, "utf8");
  } catch {
    return undefined;
  }
}

const INSTRUCTION_GLOBS = [
  "**/CLAUDE.md", "**/AGENTS.md", "**/GEMINI.md", "**/.cursorrules", "**/.windsurfrules",
  "**/.cursor/rules/**/*.{md,mdc}", "**/.github/copilot-instructions.md", "**/.github/{instructions,prompts}/**/*.md",
  "**/.claude/{agents,commands,skills}/**/*.md", "**/.agents/skills/**/*.md",
];
const SCRIPT_GLOBS = ["**/package.json", "**/*.{sh,bash,zsh,ps1}", "**/Makefile", "**/.github/workflows/*.{yml,yaml}", "**/.devcontainer/*.json", "**/justfile"];
const EXCLUDE = "**/{node_modules,.git,dist,build,.next,.venv,vendor,.drylake}/**";

async function homeInstructionFiles(): Promise<string[]> {
  const home = os.homedir();
  const out = [path.join(home, ".claude", "CLAUDE.md"), path.join(home, ".codex", "AGENTS.md"), path.join(home, ".gemini", "GEMINI.md")];
  for (const dir of [path.join(home, ".claude", "skills"), path.join(home, ".claude", "agents"), path.join(home, ".claude", "commands"), path.join(home, ".agents", "skills")]) {
    try {
      const found = await vscode.workspace.findFiles(new vscode.RelativePattern(vscode.Uri.file(dir), "**/*.md"), undefined, 300);
      out.push(...found.map((u) => u.fsPath));
    } catch {
      /* missing */
    }
  }
  return out;
}

const LEGACY_SKIP = new Set(["mcp-risk", "prompt-injection", "token-waste", "ide-bloat"]);
const LEGACY_LABEL: Record<string, string> = {
  "secret-hygiene": "Secrets",
  "ide-extension-access": "Extension access",
  "blast-radius": "Blast radius",
  "deploy-surface": "Deploy surface",
  "supply-chain": "Supply chain",
  "agent-reliability": "Agent reliability",
  "suspicious-artifact": "Suspicious files",
};

function fromLegacy(g: GuardFinding): Finding {
  return {
    id: `legacy.${g.id}`,
    tab: "agent",
    ruleId: `legacy.${g.category}`,
    title: g.title,
    severity: g.severity as Severity,
    category: LEGACY_LABEL[g.category] ?? g.category,
    message: g.evidence,
    fix: g.recommendation,
    file: g.path,
    absPath: g.path && vscode.workspace.workspaceFolders?.[0] && !path.isAbsolute(g.path) ? path.join(vscode.workspace.workspaceFolders[0].uri.fsPath, g.path) : g.path,
    line: g.line,
    fixable: Boolean(g.path),
    meta: { agent: g.source },
  };
}

export async function scanAgents(): Promise<AgentResult> {
  const findings: Finding[] = [];
  const home = os.homedir();
  const folder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  const agents: AgentExtra["agents"] = [];

  // Claude Code
  const claudeFiles = [path.join(home, ".claude", "settings.json"), ...(folder ? [path.join(folder, ".claude", "settings.json"), path.join(folder, ".claude", "settings.local.json")] : [])];
  let claudeSeen = false;
  let claudeRisky = false;
  for (const file of claudeFiles) {
    const text = await readMaybe(file);
    if (text === undefined) continue;
    claudeSeen = true;
    try {
      const f = claudeSettingsFindings(file, parseJsonc(text), text);
      claudeRisky ||= f.some((x) => x.severity === "critical" || x.severity === "high");
      findings.push(...f);
    } catch { /* unparsable */ }
  }
  const claudeGlobal = path.join(home, ".claude.json");
  const globalText = await readMaybe(claudeGlobal);
  if (globalText) {
    claudeSeen = true;
    try { findings.push(...claudeGlobalFindings(claudeGlobal, JSON.parse(globalText))); } catch { /* ignore */ }
  }
  agents.push({ name: "Claude Code", config: claudeFiles[0], status: claudeSeen ? (claudeRisky ? "risky" : "ok") : "not found" });

  // Codex
  const codexFile = path.join(home, ".codex", "config.toml");
  const codexText = await readMaybe(codexFile);
  if (codexText !== undefined) {
    const f = codexConfigFindings(codexFile, codexText);
    findings.push(...f);
    agents.push({ name: "Codex", config: codexFile, status: f.some((x) => x.severity === "critical" || x.severity === "high") ? "risky" : "ok" });
  } else {
    agents.push({ name: "Codex", config: codexFile, status: "not found" });
  }

  // This editor's agent (Copilot / Cursor) — read through the settings API so every scope counts.
  const chat = vscode.workspace.getConfiguration("chat");
  const editorName = /cursor/i.test(vscode.env.appName) ? "Cursor" : vscode.env.appName.replace(/^Visual Studio Code.*/, "VS Code");
  const editorF = editorChatFindings(EDITOR_SETTINGS, {
    editorName,
    autoApprove: chat.get("tools.autoApprove"),
    globalAutoApprove: chat.get("tools.global.autoApprove"),
    terminalAutoApprove: chat.get("tools.terminal.autoApprove"),
  });
  findings.push(...editorF);
  agents.push({ name: `${editorName} agent`, config: "Settings › chat.tools", status: editorF.length ? "risky" : "ok" });

  // Instruction files and skills
  const instr = new Set<string>();
  for (const g of INSTRUCTION_GLOBS) {
    for (const u of await vscode.workspace.findFiles(g, EXCLUDE, 200)) instr.add(u.fsPath);
  }
  for (const p of await homeInstructionFiles()) instr.add(p);
  for (const file of instr) {
    const text = await readMaybe(file);
    if (!text || text.length > 512 * 1024) continue;
    const display = folder && file.startsWith(folder) ? path.relative(folder, file).replace(/\\/g, "/") : file;
    if (!isInstructionFile(display) && !isInstructionFile(file)) continue;
    findings.push(...instructionFileFindings(file, text).map((f) => ({ ...f, file: display, absPath: file })));
  }

  // Scripts that launch agents with approvals off
  for (const g of SCRIPT_GLOBS) {
    for (const u of await vscode.workspace.findFiles(g, EXCLUDE, 200)) {
      const text = await readMaybe(u.fsPath);
      if (!text || text.length > 512 * 1024) continue;
      const rel = vscode.workspace.asRelativePath(u, false).replace(/\\/g, "/");
      findings.push(...scriptFlagFindings(rel, text).map((f) => ({ ...f, absPath: u.fsPath })));
    }
  }

  // The original DryLake scan: secrets in reach, extension access, deploy surface, connection map, six scores.
  const extra: AgentExtra = { secrets: [], extensions: [], deploy: { deployment: [], ci: [], iac: [], credentialFiles: [] }, agents, instructionFiles: instr.size };
  try {
    const legacy = await runSecurityScan(vscode.workspace.getConfiguration("drylake"));
    findings.push(...legacy.findings.filter((g) => !LEGACY_SKIP.has(g.category)).map(fromLegacy));
    extra.categoryScores = legacy.categoryScores;
    extra.secrets = legacy.secrets
      .filter((s) => s.variableName)
      .map((s) => ({ name: s.variableName!, path: s.path, line: s.line, type: s.type, severity: s.severity }));
    extra.extensions = legacy.extensions
      .filter((e) => !e.isBuiltin && e.accessLevel !== "low")
      .map((e) => ({ id: e.id, name: e.displayName, access: e.accessLevel, flags: e.riskFlags }));
    extra.deploy = {
      deployment: legacy.workspaceSurface.deploymentFiles.map((d) => d.path),
      ci: legacy.workspaceSurface.ciWorkflowFiles.map((d) => d.path),
      iac: legacy.workspaceSurface.iacFiles.map((d) => d.path),
      credentialFiles: legacy.workspaceSurface.credentialLikeFiles.map((d) => d.path),
    };
    extra.map = {
      nodes: legacy.connectionMap.nodes.map((n) => ({ id: n.id, type: n.type, label: n.label, severity: n.severity })),
      edges: legacy.connectionMap.edges.map((e) => ({ from: e.from, to: e.to, label: e.label, severity: e.severity })),
    };
  } catch {
    // The extended scan is best-effort; agent checks above still stand.
  }

  const unique = new Map<string, Finding>();
  for (const f of findings) if (!unique.has(f.id)) unique.set(f.id, f);
  return { scannedAt: new Date().toISOString(), findings: [...unique.values()], extra };
}

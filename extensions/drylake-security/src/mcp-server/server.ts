// DryLake MCP server (stdio). Lets Hermes Agent, Claude Code, Cursor and other MCP clients call DryLake's
// scanners as tools. Requires a registered DryLake account (signed in once from the VS Code extension).
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import https from "node:https";
import os from "node:os";
import path from "node:path";

import { type Finding, countBySeverity, scoreFindings, sortFindings } from "../core/findings";
import { analyzeText, redactInlineSecrets } from "../review/analyze";
import { LANGUAGE_BY_EXTENSION } from "../review/rules";
import { auditServer, crossServerFindings } from "../mcp/audit";
import { parseJsonc, serversFromCodexToml, serversFromJson, userConfigLocations } from "../mcp/configs";
import { claudeSettingsFindings, codexConfigFindings, instructionFileFindings, isInstructionFile } from "../agent/checks";
import { applyLearning, emptyState, type LearningState } from "../learn/engine";
import { checkAction } from "../firewall/check-action";
import { vibeCheck } from "../vibe/check";
import { isQuantumCandidate, quantumCheck } from "../quantum/check";

const VERSION = "1.3.1";
const DRYLAKE_DIR = path.join(os.homedir(), ".drylake");
const CREDS = path.join(DRYLAKE_DIR, "credentials.json");
const LEARNING = path.join(DRYLAKE_DIR, "learning.json");
const SKIP = new Set(["node_modules", ".git", ".next", "dist", "build", "out", "coverage", ".venv", "venv", "__pycache__", "vendor", "target", ".drylake"]);

type Creds = { email?: string; token?: string; baseUrl?: string; validatedAt?: string };

/** Account check over hybrid post-quantum TLS (ML-KEM-768 + X25519), falling back to normal TLS on older runtimes. */
function accountCheck(url: string, token: string): Promise<{ status: number }> {
  const plain = () => fetch(url, { headers: { "x-xupra-extension-token": token }, signal: AbortSignal.timeout(8000) }).then((r) => ({ status: r.status }));
  if (!url.startsWith("https:")) return plain();
  return new Promise<{ status: number }>((resolve, reject) => {
    const req = https.get(url, { headers: { "x-xupra-extension-token": token }, ecdhCurve: "X25519MLKEM768:X25519", timeout: 8000 }, (res) => {
      res.resume();
      resolve({ status: res.statusCode ?? 0 });
    });
    req.on("timeout", () => req.destroy(new Error("timed out")));
    req.on("error", reject);
  }).catch((error: Error) => (/curve|group|ECDH/i.test(error.message) ? plain() : Promise.reject(error)));
}

async function registration(): Promise<{ ok: boolean; email?: string; message?: string }> {
  if (!existsSync(CREDS)) return { ok: false, message: "DryLake requires a free account. Install the DryLake extension in VS Code or Cursor, click the DryLake shield, and create a free account — then this MCP server works automatically." };
  let creds: Creds;
  try { creds = JSON.parse(readFileSync(CREDS, "utf8")) as Creds; } catch { return { ok: false, message: "DryLake credentials are unreadable. Sign in again from the DryLake extension." }; }
  if (!creds.token) return { ok: false, message: "Sign in to DryLake from the VS Code extension first." };
  const age = creds.validatedAt ? Date.now() - Date.parse(creds.validatedAt) : Infinity;
  if (age < 12 * 3600_000) return { ok: true, email: creds.email };
  try {
    const res = await accountCheck(`${creds.baseUrl ?? "https://drylake.xupracorp.com"}/api/v1/extension/account`, creds.token);
    if (res.status === 401 || res.status === 403) return { ok: false, message: "Your DryLake session expired. Sign in again from the DryLake extension." };
    if (res.status >= 200 && res.status < 300) {
      creds.validatedAt = new Date().toISOString();
      writeFileSync(CREDS, JSON.stringify(creds, null, 2), { mode: 0o600 });
      return { ok: true, email: creds.email };
    }
  } catch { /* offline: allow a grace period */ }
  return age < 7 * 86400_000 ? { ok: true, email: creds.email } : { ok: false, message: "Could not verify your DryLake account. Connect to the internet or sign in again." };
}

function learning(): LearningState {
  try { return JSON.parse(readFileSync(LEARNING, "utf8")) as LearningState; } catch { return emptyState(); }
}
function saveLearning(s: LearningState) {
  try { mkdirSync(DRYLAKE_DIR, { recursive: true }); writeFileSync(LEARNING, JSON.stringify(s)); } catch { /* best effort */ }
}

function walk(root: string, max: number, filter: (rel: string) => boolean): string[] {
  const out: string[] = [];
  const visit = (dir: string) => {
    if (out.length >= max) return;
    let entries: string[];
    try { entries = readdirSync(dir); } catch { return; }
    for (const name of entries) {
      if (out.length >= max) return;
      if (SKIP.has(name)) continue;
      const p = path.join(dir, name);
      let st;
      try { st = statSync(p); } catch { continue; }
      if (st.isDirectory()) visit(p);
      else if (st.size < 512 * 1024 && filter(path.relative(root, p).replace(/\\/g, "/"))) out.push(p);
    }
  };
  visit(root);
  return out;
}

function report(findings: Finding[], scannedFiles?: Set<string>) {
  const state = learning();
  const { visible, hidden } = applyLearning(state, findings, new Date().toISOString(), scannedFiles);
  saveLearning(state);
  return {
    score: scoreFindings(visible),
    counts: countBySeverity(visible),
    hiddenByYourLearning: hidden.length,
    findings: sortFindings(visible).slice(0, 200).map((f) => ({
      severity: f.severity, title: f.title, rule: f.ruleId, cwe: f.cwe, where: f.file ? `${f.file}${f.line ? `:${f.line}` : ""}` : undefined,
      message: f.message, fix: f.fix, evidence: f.evidence ? redactInlineSecrets(f.evidence) : undefined,
      status: (f as { learn?: { status: string } }).learn?.status,
    })),
  };
}

const TOOLS = [
  {
    name: "drylake_scan_code",
    description: "Security code review of a folder: injection, hardcoded secrets/API keys, weak crypto, XSS, SSRF, path traversal, CI/CD and IaC issues. Results are personalized by what the user has fixed or dismissed before.",
    inputSchema: { type: "object", properties: { path: { type: "string", description: "Folder to scan (default: current directory)" }, max_files: { type: "number" } } },
  },
  {
    name: "drylake_check_code",
    description: "Check a code snippet for security issues BEFORE writing it to disk. Use this on code you are about to generate.",
    inputSchema: { type: "object", properties: { code: { type: "string" }, filename: { type: "string", description: "Name with extension, e.g. app.py, used to pick the language" } }, required: ["code", "filename"] },
  },
  {
    name: "drylake_check_command",
    description: "Agentic firewall check: call this BEFORE running a shell command, reading a sensitive file, writing a file or fetching a URL. Returns allow / ask / deny with the reason (destructive deletes, credential exfiltration, reverse shells, force-push, publishing, hardcoded secrets, prompt-injection writes). If the result is deny, do not run it; if ask, get the user's OK first.",
    inputSchema: { type: "object", properties: { command: { type: "string", description: "Shell command to check" }, tool: { type: "string", description: "Optional: Read, Write, Edit or WebFetch instead of a shell command" }, file_path: { type: "string" }, content: { type: "string", description: "For Write/Edit: the text to be written" }, url: { type: "string" } } },
  },
  {
    name: "drylake_app_security_check",
    description: "App Security Check of an app folder before launch: Supabase Row Level Security, service-role keys in frontend code, secrets in NEXT_PUBLIC_/VITE_ env vars, .env not git-ignored, AI keys in the browser, unverified Stripe webhooks, API routes without auth, open Firebase rules. Returns a 0-100 score and fixes.",
    inputSchema: { type: "object", properties: { path: { type: "string", description: "App folder (default: current directory)" } } },
  },
  {
    name: "drylake_quantum_check",
    description: "Quantum-safe crypto check of a folder: finds RSA, elliptic-curve (ECDSA, ECDH, Ed25519, X25519), Diffie-Hellman and DSA use that a large quantum computer breaks, RSA/ECDSA JWTs, plus crypto broken today (RSA keys under 2048 bits, DES/3DES/RC4, AES-ECB, MD5/SHA-1, TLS 1.0/1.1, private keys in the repo). Returns an algorithm inventory, a verdict and where each one is used.",
    inputSchema: { type: "object", properties: { path: { type: "string", description: "Project folder (default: current directory)" } } },
  },
  {
    name: "drylake_scan_mcp",
    description: "Audit every MCP server configured on this machine (VS Code, Cursor, Claude Code, Claude Desktop, Windsurf, Codex, Gemini CLI, Cline): unpinned packages, plaintext keys, remote servers without auth, whole-disk access, auto-approved tools.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "drylake_scan_agents",
    description: "Check AI agent safety settings (Claude Code permission mode and hooks, Codex sandbox/approval policy) and scan agent instruction files (CLAUDE.md, AGENTS.md, .cursor/rules, skills) in a folder for prompt injection and hidden characters.",
    inputSchema: { type: "object", properties: { path: { type: "string" } } },
  },
];

async function callTool(name: string, args: Record<string, unknown>) {
  const reg = await registration();
  if (!reg.ok) return { isError: true, text: reg.message! };
  if (name === "drylake_check_code") {
    const code = String(args.code ?? "");
    const filename = String(args.filename ?? "snippet.txt");
    return { text: JSON.stringify(report(analyzeText(filename, code)), null, 2) };
  }
  if (name === "drylake_check_command") {
    return { text: JSON.stringify(checkAction(args), null, 2) };
  }
  // drylake_vibe_check is the old name, kept so existing agent setups keep working.
  if (name === "drylake_app_security_check" || name === "drylake_vibe_check") {
    const root = path.resolve(String(args.path ?? process.cwd()));
    const files = walk(root, 4000, (rel) => /\.(?:[cm]?[jt]sx?|vue|svelte|astro|py|sql|rules|html)$/i.test(rel) || /(?:^|\/)(?:\.env(?:\.[\w-]+)?|\.gitignore|package\.json|database\.rules\.json)$/.test(rel));
    const r = vibeCheck(files.flatMap((p) => {
      try { return [{ path: path.relative(root, p).replace(/\\/g, "/"), text: readFileSync(p, "utf8") }]; } catch { return []; }
    }));
    return { text: JSON.stringify({ path: root, filesChecked: files.length, stack: r.stack, verdict: r.verdict, ...report(r.findings) }, null, 2) };
  }
  if (name === "drylake_quantum_check") {
    const root = path.resolve(String(args.path ?? process.cwd()));
    const files = walk(root, 6000, isQuantumCandidate);
    const r = quantumCheck(files.flatMap((p) => {
      try { return [{ path: path.relative(root, p).replace(/\\/g, "/"), text: readFileSync(p, "utf8") }]; } catch { return []; }
    }));
    return { text: JSON.stringify({ path: root, filesChecked: files.length, verdict: r.verdict, inventory: r.inventory, ...report(r.findings) }, null, 2) };
  }
  if (name === "drylake_scan_code") {
    const root = path.resolve(String(args.path ?? process.cwd()));
    const exts = new Set(Object.keys(LANGUAGE_BY_EXTENSION));
    const files = walk(root, Number(args.max_files ?? 3000), (rel) => exts.has(path.extname(rel).toLowerCase()) || /(^|\/)Dockerfile$/.test(rel));
    const findings = files.flatMap((p) => {
      const rel = path.relative(root, p).replace(/\\/g, "/");
      try { return analyzeText(rel, readFileSync(p, "utf8")); } catch { return []; }
    });
    const rels = new Set(files.map((p) => path.relative(root, p).replace(/\\/g, "/")));
    return { text: JSON.stringify({ path: root, filesScanned: files.length, ...report(findings, rels) }, null, 2) };
  }
  if (name === "drylake_scan_mcp") {
    const findings: Finding[] = [];
    const servers: Array<{ name: string; client: string; launch: string; pinned: unknown }> = [];
    const all = [];
    for (const loc of userConfigLocations()) {
      if (!existsSync(loc.path)) continue;
      try {
        const text = readFileSync(loc.path, "utf8");
        const parsed = loc.format === "toml" ? serversFromCodexToml(text, { client: loc.client, configPath: loc.path, scope: loc.scope }) : serversFromJson(parseJsonc(text), { client: loc.client, configPath: loc.path, scope: loc.scope });
        for (const s of parsed) {
          const a = auditServer(s);
          findings.push(...a.findings);
          servers.push({ name: s.name, client: s.client, launch: redactInlineSecrets(s.url ?? `${s.command} ${s.args.join(" ")}`), pinned: a.risk.pinned });
          all.push(s);
        }
      } catch { /* skip unreadable */ }
    }
    findings.push(...crossServerFindings(all));
    return { text: JSON.stringify({ servers, ...report(findings) }, null, 2) };
  }
  if (name === "drylake_scan_agents") {
    const root = path.resolve(String(args.path ?? process.cwd()));
    const findings: Finding[] = [];
    for (const file of [path.join(os.homedir(), ".claude", "settings.json"), path.join(root, ".claude", "settings.json"), path.join(root, ".claude", "settings.local.json")]) {
      if (!existsSync(file)) continue;
      try { const t = readFileSync(file, "utf8"); findings.push(...claudeSettingsFindings(file, parseJsonc(t), t)); } catch { /* skip */ }
    }
    const codex = path.join(os.homedir(), ".codex", "config.toml");
    if (existsSync(codex)) findings.push(...codexConfigFindings(codex, readFileSync(codex, "utf8")));
    for (const p of walk(root, 500, (rel) => isInstructionFile(rel))) {
      try { findings.push(...instructionFileFindings(path.relative(root, p).replace(/\\/g, "/"), readFileSync(p, "utf8"))); } catch { /* skip */ }
    }
    return { text: JSON.stringify(report(findings), null, 2) };
  }
  return { isError: true, text: `Unknown tool ${name}` };
}

// ── JSON-RPC over stdio (newline-delimited) ──
let buffer = "";
const send = (msg: unknown) => process.stdout.write(`${JSON.stringify(msg)}\n`);
process.stdin.on("data", (chunk: Buffer) => {
  buffer += chunk.toString("utf8");
  let i: number;
  while ((i = buffer.indexOf("\n")) >= 0) {
    const line = buffer.slice(0, i).trim();
    buffer = buffer.slice(i + 1);
    if (!line) continue;
    let msg: { id?: number | string; method?: string; params?: Record<string, unknown> };
    try { msg = JSON.parse(line); } catch { continue; }
    void handle(msg);
  }
});

async function handle(msg: { id?: number | string; method?: string; params?: Record<string, unknown> }) {
  if (msg.id === undefined) return; // notification
  try {
    if (msg.method === "initialize") {
      return send({ jsonrpc: "2.0", id: msg.id, result: { protocolVersion: (msg.params?.protocolVersion as string) ?? "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "drylake", version: VERSION } } });
    }
    if (msg.method === "ping") return send({ jsonrpc: "2.0", id: msg.id, result: {} });
    if (msg.method === "tools/list") return send({ jsonrpc: "2.0", id: msg.id, result: { tools: TOOLS } });
    if (msg.method === "tools/call") {
      const r = await callTool(String(msg.params?.name ?? ""), (msg.params?.arguments as Record<string, unknown>) ?? {});
      return send({ jsonrpc: "2.0", id: msg.id, result: { content: [{ type: "text", text: r.text }], isError: Boolean(r.isError) } });
    }
    send({ jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: `Method not found: ${msg.method}` } });
  } catch (error) {
    send({ jsonrpc: "2.0", id: msg.id, error: { code: -32603, message: error instanceof Error ? error.message : String(error) } });
  }
}

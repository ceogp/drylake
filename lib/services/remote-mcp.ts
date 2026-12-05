// DryLake hosted MCP server (Streamable HTTP, stateless JSON). Free tools for any registered account;
// the AI fix tool needs Pro; the audit log tool needs Enterprise.
import { analyzeText, codeWindow, redactInlineSecrets } from "@/extensions/drylake-security/src/review/analyze";
import { auditServer, crossServerFindings } from "@/extensions/drylake-security/src/mcp/audit";
import { parseJsonc, serversFromCodexToml, serversFromJson } from "@/extensions/drylake-security/src/mcp/configs";
import { claudeSettingsFindings, codexConfigFindings, instructionFileFindings } from "@/extensions/drylake-security/src/agent/checks";
import { type Finding, countBySeverity, scoreFindings, sortFindings } from "@/extensions/drylake-security/src/core/findings";
import { checkAction } from "@/extensions/drylake-security/src/firewall/check-action";
import { vibeCheck } from "@/extensions/drylake-security/src/vibe/check";
import { quantumCheck } from "@/extensions/drylake-security/src/quantum/check";
import { prisma } from "@/lib/prisma";
import { generateCodeReviewFix } from "@/lib/services/code-review-fix";
import { getEntitlementsForOrganization } from "@/lib/services/entitlements";
import { recordExtensionUsageEventBestEffort } from "@/lib/services/extension-usage-events";
import { resolveGuardFixAccess } from "@/lib/services/guard-fix-access";
import { listSecurityAuditEvents } from "@/lib/services/security-audit";
import { securityPlanForTier } from "@/lib/services/security-plan";

export const MCP_SERVER_INFO = { name: "drylake", title: "DryLake Security", version: "1.3.0" };
const MAX_CODE = 200_000;

export const MCP_TOOLS = [
  {
    name: "drylake_check_code",
    title: "Security-check code",
    description: "Check source code for security issues before writing or committing it: injection, hardcoded API keys/secrets, weak crypto, XSS, SSRF, path traversal, unsafe deserialization, GitHub Actions and IaC risks. Free with a DryLake account.",
    inputSchema: { type: "object", properties: { code: { type: "string" }, filename: { type: "string", description: "File name with extension (e.g. app.py, server.ts, Dockerfile), used to choose the language rules" } }, required: ["code", "filename"] },
  },
  {
    name: "drylake_check_agent_config",
    title: "Check MCP / agent configuration",
    description: "Audit an AI agent configuration file: MCP configs (mcp.json, claude_desktop_config.json, Codex config.toml) for unpinned packages, plaintext keys, remote servers without auth, whole-disk access and auto-approved tools; Claude Code settings.json for disabled permission checks and risky hooks; and instruction files (CLAUDE.md, AGENTS.md, .cursor/rules, SKILL.md) for prompt injection and hidden characters. Free with a DryLake account.",
    inputSchema: { type: "object", properties: { filename: { type: "string" }, content: { type: "string" } }, required: ["filename", "content"] },
  },
  {
    name: "drylake_check_command",
    title: "Agentic firewall: check an action before doing it",
    description: "Call this BEFORE running a shell command, reading a sensitive file, writing a file or fetching a URL. Returns allow / ask / deny with the reason: destructive deletes, credential or .env exfiltration, reverse shells, force-push, publishing, cloud/database destroys, hardcoded secrets, prompt-injection writes to CLAUDE.md/AGENTS.md, agents disabling their own permissions. On deny, do not do it; on ask, get the user's OK first. Free with a DryLake account.",
    inputSchema: { type: "object", properties: { command: { type: "string", description: "Shell command to check" }, tool: { type: "string", description: "Optional: Read, Write, Edit or WebFetch instead of a shell command" }, file_path: { type: "string" }, content: { type: "string", description: "For Write/Edit: the text to be written" }, url: { type: "string" } } },
  },
  {
    name: "drylake_quantum_check",
    title: "Quantum-safe crypto check",
    description: "Find cryptography a large quantum computer breaks: RSA, elliptic curves (ECDSA, ECDH, Ed25519, X25519), Diffie-Hellman, DSA and RSA/ECDSA JWTs, plus crypto broken today (RSA keys under 2048 bits, DES/3DES/RC4, AES-ECB, MD5/SHA-1, TLS 1.0/1.1, private keys in the repo). Pass source files and TLS configs. Returns an algorithm inventory, a verdict and each location. Free with a DryLake account.",
    inputSchema: { type: "object", properties: { files: { type: "array", items: { type: "object", properties: { path: { type: "string" }, content: { type: "string" } }, required: ["path", "content"] } } }, required: ["files"] },
  },
  {
    name: "drylake_app_security_check",
    title: "App Security Check (is this app safe to ship?)",
    description: "Pre-launch security check for AI-built apps. Pass the app's relevant files (.env*, .gitignore, package.json, SQL migrations, firestore.rules, API routes, client components). Finds Supabase tables without Row Level Security, service-role keys in frontend code, secrets in NEXT_PUBLIC_/VITE_ env vars, .env not git-ignored, AI keys in the browser, unverified Stripe webhooks, API routes without auth and open Firebase rules. Returns a 0-100 score and fixes. Secret values are never returned. Free with a DryLake account.",
    inputSchema: { type: "object", properties: { files: { type: "array", items: { type: "object", properties: { path: { type: "string" }, content: { type: "string" } }, required: ["path", "content"] } } }, required: ["files"] },
  },
  {
    name: "drylake_fix_code",
    title: "Fix a security issue with DryLake AI (Pro)",
    description: "DryLake AI rewrites the code to fix the most severe security issue (or the one on the given line) and returns the fixed code with an explanation. Secrets are redacted before the model sees the code. Requires DryLake Pro ($10/month, 7-day free trial).",
    inputSchema: { type: "object", properties: { code: { type: "string" }, filename: { type: "string" }, line: { type: "number", description: "Optional: fix the issue on this line" } }, required: ["code", "filename"] },
  },
  {
    name: "drylake_account",
    title: "DryLake account and plan",
    description: "Show the DryLake account this key belongs to, its plan, and which tools it can use.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "drylake_audit_log",
    title: "Organization security audit log (Enterprise)",
    description: "List recent security events across the organization: scans, fixes, ignores, MCP approvals and sealed secrets. Requires DryLake Enterprise and an owner/admin key.",
    inputSchema: { type: "object", properties: { days: { type: "number", default: 7 }, limit: { type: "number", default: 50 } } },
  },
];

type Ctx = { organizationId: string; userId: string };
type ToolResult = { text: string; isError?: boolean };

export function report(findings: Finding[]) {
  const sorted = sortFindings(findings);
  return {
    score: scoreFindings(sorted),
    counts: countBySeverity(sorted),
    findings: sorted.slice(0, 100).map((f) => ({
      severity: f.severity, title: f.title, rule: f.ruleId, cwe: f.cwe,
      line: f.line, message: f.message, fix: f.fix, evidence: f.evidence ? redactInlineSecrets(f.evidence) : undefined,
    })),
  };
}

export function checkConfig(filename: string, content: string): Finding[] {
  const name = filename.toLowerCase();
  const loc = { client: "Workspace" as const, configPath: filename, scope: "workspace" as const };
  if (name.endsWith(".toml")) {
    const servers = serversFromCodexToml(content, { ...loc, client: "Codex" });
    return [...servers.flatMap((s) => auditServer(s).findings), ...crossServerFindings(servers), ...codexConfigFindings(filename, content)];
  }
  if (name.endsWith(".json") || name.endsWith(".jsonc")) {
    const json = parseJsonc(content);
    const servers = serversFromJson(json, loc);
    const out = [...servers.flatMap((s) => auditServer(s).findings), ...crossServerFindings(servers)];
    if (/settings(\.local)?\.json$/.test(name) || (json && typeof json === "object" && ("permissions" in (json as object) || "hooks" in (json as object)))) {
      out.push(...claudeSettingsFindings(filename, json, content));
    }
    return out;
  }
  return instructionFileFindings(filename, content);
}

async function plan(organizationId: string) {
  const { resolved } = await getEntitlementsForOrganization(organizationId);
  return { tier: resolved.plan, plan: securityPlanForTier(resolved.plan) };
}

export async function callMcpTool(ctx: Ctx, name: string, args: Record<string, unknown>): Promise<ToolResult> {
  void recordExtensionUsageEventBestEffort({
    organizationId: ctx.organizationId,
    actorUserId: ctx.userId,
    event: { eventName: "mcp_tool_call", actionType: name, metadata: { tool: name, source: "remote_mcp" } },
  });

  if (name === "drylake_check_code") {
    const code = String(args.code ?? "");
    if (code.length > MAX_CODE) return { isError: true, text: `Code is too large (max ${MAX_CODE / 1000} KB per call).` };
    return { text: JSON.stringify(report(analyzeText(String(args.filename ?? "snippet.txt"), code)), null, 2) };
  }

  if (name === "drylake_check_agent_config") {
    const content = String(args.content ?? "");
    if (content.length > MAX_CODE) return { isError: true, text: "File is too large." };
    try {
      return { text: JSON.stringify(report(checkConfig(String(args.filename ?? "config.json"), content)), null, 2) };
    } catch (error) {
      return { isError: true, text: `Could not parse the file: ${error instanceof Error ? error.message : String(error)}` };
    }
  }

  if (name === "drylake_check_command") {
    return { text: JSON.stringify(checkAction(args), null, 2) };
  }

  if (name === "drylake_quantum_check") {
    const raw = Array.isArray(args.files) ? (args.files as Array<{ path?: unknown; content?: unknown }>) : [];
    const files = raw.slice(0, 2000).map((f) => ({ path: String(f.path ?? "").replace(/\\/g, "/").replace(/^\.\//, ""), text: String(f.content ?? "") })).filter((f) => f.path);
    if (!files.length) return { isError: true, text: "Pass files: [{ path, content }] with the source files and TLS configs to check." };
    if (files.reduce((n, f) => n + f.text.length, 0) > 4_000_000) return { isError: true, text: "Too much content (max 4 MB per call). Send the files in batches." };
    const r = quantumCheck(files);
    return { text: JSON.stringify({ filesChecked: files.length, verdict: r.verdict, inventory: r.inventory, ...report(r.findings), checked: r.checked }, null, 2) };
  }

  // drylake_vibe_check is the old name, kept so existing agent setups keep working.
  if (name === "drylake_app_security_check" || name === "drylake_vibe_check") {
    const raw = Array.isArray(args.files) ? (args.files as Array<{ path?: unknown; content?: unknown }>) : [];
    const files = raw.slice(0, 500).map((f) => ({ path: String(f.path ?? "").replace(/\\/g, "/").replace(/^\.\//, ""), text: String(f.content ?? "") })).filter((f) => f.path);
    if (!files.length) return { isError: true, text: "Pass files: [{ path, content }] with the app's .env*, .gitignore, package.json, SQL migrations, rules files and API routes." };
    if (files.reduce((n, f) => n + f.text.length, 0) > 4_000_000) return { isError: true, text: "Too much content (max 4 MB per call). Send the config, migration, rules and API route files first." };
    const r = vibeCheck(files);
    return { text: JSON.stringify({ filesChecked: files.length, stack: r.stack, verdict: r.verdict, ...report(r.findings), checked: r.checked }, null, 2) };
  }

  if (name === "drylake_account") {
    const [user, p] = await Promise.all([prisma.user.findUnique({ where: { id: ctx.userId }, select: { email: true } }), plan(ctx.organizationId)]);
    return {
      text: JSON.stringify({
        email: user?.email, plan: p.plan,
        tools: { drylake_check_code: true, drylake_check_agent_config: true, drylake_check_command: true, drylake_quantum_check: true, drylake_app_security_check: true, drylake_fix_code: p.plan !== "free", drylake_audit_log: p.plan === "enterprise" },
        upgrade: p.plan === "free" ? "https://drylake.xupracorp.com/pricing (Pro: 7-day free trial)" : undefined,
      }, null, 2),
    };
  }

  if (name === "drylake_fix_code") {
    const access = await resolveGuardFixAccess(ctx.organizationId);
    if (!access.paid) {
      return { isError: true, text: "drylake_fix_code needs DryLake Pro ($10/month, 7-day free trial): https://drylake.xupracorp.com/pricing. drylake_check_code is free and lists the issues so you can fix them yourself." };
    }
    const code = String(args.code ?? "");
    const filename = String(args.filename ?? "snippet.txt");
    if (code.length > MAX_CODE) return { isError: true, text: "Code is too large." };
    const findings = sortFindings(analyzeText(filename, code));
    const line = Number(args.line ?? 0);
    const target = (line ? findings.find((f) => f.line === line) : undefined) ?? findings[0];
    if (!target) return { text: JSON.stringify({ fixed: false, message: "No security issues found in this code." }, null, 2) };
    const lines = code.split(/\r?\n/);
    const window = lines.length <= 300 ? { startLine: 1, endLine: lines.length, code: lines.map((l) => redactInlineSecrets(l)).join("\n") } : codeWindow(code, target.line ?? 1, 25);
    const fix = await generateCodeReviewFix({
      finding: { ruleId: target.ruleId, title: target.title, severity: target.severity, category: target.category, cwe: target.cwe, message: target.message, fix: target.fix, tab: "code" },
      file: { path: filename, language: String(target.meta?.language ?? "text") },
      window: { startLine: window.startLine, endLine: window.endLine, code: window.code },
      focusLine: target.line ?? 1,
      sourceClient: "remote_mcp",
    }, { model: access.model });
    const fixedCode = [...lines.slice(0, window.startLine - 1), fix.replacement, ...lines.slice(window.endLine)].join("\n");
    return {
      text: JSON.stringify({
        fixed: true, issue: `${target.title} (${target.severity}${target.cwe ? `, ${target.cwe}` : ""}) at line ${target.line}`,
        summary: fix.summary, explanation: fix.explanation, confidence: fix.confidence,
        note: /<REDACTED>/.test(fix.replacement) ? "The fix touches a line that held a secret; re-insert your secret reference (e.g. an environment variable) before saving." : undefined,
        fixedCode, remainingIssues: findings.length - 1,
      }, null, 2),
    };
  }

  if (name === "drylake_audit_log") {
    const p = await plan(ctx.organizationId);
    if (p.plan !== "enterprise") return { isError: true, text: "drylake_audit_log needs DryLake Enterprise ($40/month)." };
    const membership = await prisma.organizationMembership.findFirst({ where: { organizationId: ctx.organizationId, userId: ctx.userId }, select: { role: true } });
    if (!membership || !["owner", "admin"].includes(membership.role)) return { isError: true, text: "Only organization owners and admins can read the audit log." };
    const rows = await listSecurityAuditEvents(ctx.organizationId, { days: Number(args.days ?? 7), limit: Math.min(200, Number(args.limit ?? 50)) });
    return { text: JSON.stringify({ events: rows }, null, 2) };
  }

  return { isError: true, text: `Unknown tool: ${name}` };
}

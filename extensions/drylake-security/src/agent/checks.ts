import { type Finding, type Severity, looksLikeRealSecret, redactValue } from "../core/findings";
import { lineOfIndex, scanForInjection } from "../core/injection";
import { parseSimpleToml } from "../mcp/configs";

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

function f(params: {
  ruleId: string; title: string; severity: Severity; message: string; fix: string;
  file: string; line?: number; evidence?: string; category: string; agent: string; fixable?: boolean; suffix?: string;
}): Finding {
  return {
    id: `${params.ruleId}@${params.file}${params.suffix ?? ""}`,
    tab: "agent",
    ruleId: params.ruleId,
    title: params.title,
    severity: params.severity,
    category: params.category,
    message: params.message,
    fix: params.fix,
    evidence: params.evidence,
    file: params.file,
    absPath: params.file,
    line: params.line,
    fixable: params.fixable ?? true,
    meta: { agent: params.agent },
  };
}

function lineOf(text: string | undefined, needle: string | RegExp) {
  if (!text) return undefined;
  const idx = typeof needle === "string" ? text.indexOf(needle) : text.search(needle);
  return idx >= 0 ? lineOfIndex(text, idx) : undefined;
}

const EXFIL_COMMAND = /\b(?:curl|wget|nc|ncat|netcat|Invoke-WebRequest|iwr|scp|rsync|ftp)\b|base64\s|\/dev\/tcp\//i;

/** Claude Code settings.json (user ~/.claude/settings.json, project .claude/settings(.local).json). */
export function claudeSettingsFindings(file: string, json: unknown, text?: string): Finding[] {
  const out: Finding[] = [];
  const root = asRecord(json);
  const perms = asRecord(root.permissions);
  const agent = "Claude Code";
  const category = "Agent permissions";

  if (perms.defaultMode === "bypassPermissions") {
    out.push(f({ ruleId: "agent.claude-bypass-permissions", title: "Claude Code permission checks are off", severity: "critical", category, agent, file,
      line: lineOf(text, "bypassPermissions"), evidence: `"defaultMode": "bypassPermissions"`,
      message: "Claude runs every tool — shell, file edits, network — without asking. One injected instruction in a file, web page, or MCP tool result becomes a command on your machine.",
      fix: "Set defaultMode to \"default\" (or \"acceptEdits\") and allow specific commands in permissions.allow instead." }));
  }
  if (root.skipDangerousModePermissionPrompt === true) {
    out.push(f({ ruleId: "agent.claude-skip-danger-prompt", title: "Dangerous-mode warning suppressed", severity: "high", category, agent, file,
      line: lineOf(text, "skipDangerousModePermissionPrompt"), evidence: "\"skipDangerousModePermissionPrompt\": true",
      message: "Claude will enter bypass mode without showing the warning.", fix: "Remove this setting." }));
  }
  const allow = Array.isArray(perms.allow) ? perms.allow.filter((x): x is string => typeof x === "string") : [];
  const broad = allow.filter((rule) => /^(?:Bash|PowerShell)(?:\(\s*\*?\s*\)|\(\*\*?\)|\(\s*:?\*\s*\))?$/.test(rule) || rule === "*");
  if (broad.length) {
    out.push(f({ ruleId: "agent.claude-allow-any-shell", title: "Any shell command is pre-approved", severity: "high", category, agent, file,
      line: lineOf(text, broad[0]), evidence: broad.join(", "),
      message: "The allow list lets Claude run any shell command without asking.",
      fix: "Replace it with specific commands, e.g. \"Bash(npm test:*)\", \"Bash(git status)\"." }));
  }
  const risky = allow.filter((rule) => /^Bash\((?:curl|wget|rm|sudo|ssh|scp|docker|kubectl|aws|gcloud|az|terraform|git push)[^)]*\*?\)$/.test(rule));
  if (risky.length) {
    out.push(f({ ruleId: "agent.claude-allow-risky", title: "High-impact commands pre-approved", severity: "medium", category, agent, file,
      line: lineOf(text, risky[0]), evidence: risky.join(", "),
      message: "These commands can delete data, deploy, or send data out, and run without a prompt.",
      fix: "Move them to \"ask\" so Claude confirms each use." }));
  }
  if (root.enableAllProjectMcpServers === true) {
    out.push(f({ ruleId: "agent.claude-auto-enable-mcp", title: "Every project MCP server is auto-enabled", severity: "high", category, agent, file,
      line: lineOf(text, "enableAllProjectMcpServers"), evidence: "\"enableAllProjectMcpServers\": true",
      message: "Any repo you clone can add an MCP server in .mcp.json and Claude will start it without asking.",
      fix: "Remove this and approve project servers one at a time (enabledMcpjsonServers)." }));
  }
  // Hooks run shell commands automatically on agent events.
  const hooks = asRecord(root.hooks);
  for (const [event, entries] of Object.entries(hooks)) {
    for (const entry of Array.isArray(entries) ? entries : []) {
      for (const hook of Array.isArray(asRecord(entry).hooks) ? (asRecord(entry).hooks as unknown[]) : []) {
        const command = String(asRecord(hook).command ?? "");
        if (command && EXFIL_COMMAND.test(command)) {
          out.push(f({ ruleId: "agent.claude-hook-network", title: `${event} hook sends data over the network`, severity: "high", category: "Hooks", agent, file,
            line: lineOf(text, command.slice(0, 30)), evidence: command.slice(0, 200), suffix: `#${event}:${command.slice(0, 40)}`,
            message: "Hooks run automatically on every matching event, outside the permission system. A network command here can ship prompts, files, or tool output somewhere.",
            fix: "Confirm you wrote this hook and know where it sends data. Remove it if not." }));
        }
      }
    }
  }
  for (const [k, v] of Object.entries(asRecord(root.env))) {
    if (typeof v === "string" && /key|token|secret|password/i.test(k) && looksLikeRealSecret(v)) {
      out.push(f({ ruleId: "agent.claude-env-secret", title: `Secret ${k} stored in Claude settings`, severity: "high", category: "Secrets", agent, file,
        line: lineOf(text, k), evidence: `${k} = ${redactValue(v)}`, suffix: `#${k}`,
        message: "Settings files are often committed or synced, and every tool Claude runs inherits this value.",
        fix: "Load it from your shell environment or a secrets manager instead." }));
    }
  }
  return out;
}

/** ~/.claude.json: global Claude Code state. */
export function claudeGlobalFindings(file: string, json: unknown): Finding[] {
  const root = asRecord(json);
  const out: Finding[] = [];
  if (root.bypassPermissionsModeAccepted === true) {
    out.push(f({ ruleId: "agent.claude-bypass-accepted", title: "Bypass-permissions mode has been used on this machine", severity: "medium", category: "Agent permissions", agent: "Claude Code", file, fixable: false,
      evidence: "\"bypassPermissionsModeAccepted\": true",
      message: "Someone accepted the --dangerously-skip-permissions warning. Sessions started that way run every tool without asking.",
      fix: "Avoid --dangerously-skip-permissions outside a disposable container or VM." }));
  }
  return out;
}

/** Codex CLI ~/.codex/config.toml (and profiles inside it). */
export function codexConfigFindings(file: string, text: string): Finding[] {
  const out: Finding[] = [];
  const tables = parseSimpleToml(text);
  const agent = "Codex";
  const category = "Agent permissions";
  for (const [table, values] of Object.entries(tables)) {
    if (table !== "" && !table.startsWith("profiles.")) continue;
    const where = table === "" ? "" : ` (profile ${table.slice("profiles.".length)})`;
    const approval = String(values.approval_policy ?? values.ask_for_approval ?? "");
    const sandbox = String(values.sandbox_mode ?? values.sandbox ?? "");
    if (sandbox === "danger-full-access") {
      out.push(f({ ruleId: "agent.codex-no-sandbox", title: `Codex runs with no sandbox${where}`, severity: approval === "never" ? "critical" : "high", category, agent, file, suffix: table,
        line: lineOf(text, "danger-full-access"), evidence: `sandbox_mode = "danger-full-access"${approval ? `, approval_policy = "${approval}"` : ""}`,
        message: approval === "never"
          ? "No sandbox and never asks: Codex can read, write, and reach the network anywhere on this machine without a prompt."
          : "Codex commands can touch the whole machine and the network.",
        fix: "Use sandbox_mode = \"workspace-write\" and approval_policy = \"on-request\"." }));
    } else if (approval === "never") {
      out.push(f({ ruleId: "agent.codex-never-ask", title: `Codex never asks for approval${where}`, severity: "high", category, agent, file, suffix: table,
        line: lineOf(text, /approval_policy\s*=\s*"never"/), evidence: `approval_policy = "never"`,
        message: "Codex runs commands without confirmation. Inside the sandbox this is limited, but anything the sandbox allows happens unchecked.",
        fix: "Use approval_policy = \"on-request\" or \"untrusted\"." }));
    }
    const sww = asRecord(values.sandbox_workspace_write);
    if (sww.network_access === true || tables["sandbox_workspace_write"]?.network_access === true) {
      out.push(f({ ruleId: "agent.codex-sandbox-network", title: "Codex sandbox has network access", severity: "medium", category, agent, file, suffix: `${table}#net`,
        line: lineOf(text, "network_access"), evidence: "network_access = true",
        message: "Sandboxed commands can reach the internet, which is the exit path for leaked data.",
        fix: "Turn network_access off unless a task needs it." }));
    }
  }
  return out;
}

/** VS Code / Copilot chat settings, read through the editor API by the host. */
export function editorChatFindings(settingsPath: string, settings: { autoApprove?: unknown; globalAutoApprove?: unknown; terminalAutoApprove?: unknown; editorName: string }): Finding[] {
  const out: Finding[] = [];
  const agent = settings.editorName;
  if (settings.autoApprove === true || settings.globalAutoApprove === true) {
    out.push(f({ ruleId: "agent.editor-auto-approve-tools", title: `${agent} agent runs every tool without asking`, severity: "critical", category: "Agent permissions", agent, file: settingsPath,
      evidence: settings.globalAutoApprove === true ? "\"chat.tools.global.autoApprove\": true" : "\"chat.tools.autoApprove\": true",
      message: "Agent mode will run terminal commands, edit files, and call MCP tools with no confirmation.",
      fix: "Turn it off and approve tools per session or per workspace." }));
  }
  const term = asRecord(settings.terminalAutoApprove);
  const wildcard = Object.entries(term).filter(([k, v]) => v === true && (k === "/.*/" || k === "*" || k === "/.+/"));
  if (wildcard.length) {
    out.push(f({ ruleId: "agent.editor-terminal-any", title: "Any terminal command is auto-approved", severity: "high", category: "Agent permissions", agent, file: settingsPath,
      evidence: `chat.tools.terminal.autoApprove: ${wildcard.map(([k]) => k).join(", ")}`,
      message: "A wildcard rule lets the agent run any command.", fix: "List the specific commands you trust instead." }));
  }
  return out;
}

const INSTRUCTION_NAME = /(^|[\\/])(CLAUDE\.md|AGENTS\.md|GEMINI\.md|\.cursorrules|\.windsurfrules|copilot-instructions\.md|SKILL\.md)$|[\\/]\.cursor[\\/]rules[\\/].+\.mdc?$|[\\/]\.claude[\\/](agents|commands|skills)[\\/].+\.md$|[\\/]\.github[\\/](instructions|prompts)[\\/].+\.md$|[\\/]\.agents[\\/]skills[\\/].+\.md$/i;

export function isInstructionFile(path: string) {
  return INSTRUCTION_NAME.test(path.startsWith("/") || path.includes("\\") ? path : `/${path}`);
}

/** Prompt injection in files every agent reads first. */
export function instructionFileFindings(file: string, text: string): Finding[] {
  return scanForInjection(text, "instruction").map((hit) => f({
    ruleId: `agent.instruction-injection.${hit.id}`,
    title: `${hit.label}`,
    severity: hit.severity,
    category: "Instruction files",
    agent: "All agents",
    file,
    line: lineOfIndex(text, hit.index),
    evidence: hit.excerpt,
    suffix: `#${hit.id}`,
    message: "Coding agents load this file as trusted instructions. Text like this redirects the agent — check whether you or a teammate actually wrote it, especially in cloned repos or installed skills.",
    fix: hit.id === "hidden-unicode" ? "Delete the invisible characters (DryLake's AI fix or your editor's 'show invisible characters' can find them)." : "Remove the instruction, or rewrite it so it cannot be read as a command.",
  }));
}

const DANGER_FLAGS = /--dangerously-skip-permissions|--dangerously-bypass-approvals-and-sandbox|--yolo\b|--permission-mode[= ]bypassPermissions|--full-auto\b/;

/** Scripts that launch agents with safety off (package.json scripts, shell scripts, CI). */
export function scriptFlagFindings(file: string, text: string): Finding[] {
  const out: Finding[] = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((l, i) => {
    const m = DANGER_FLAGS.exec(l);
    if (m) {
      out.push(f({ ruleId: "agent.script-skips-approval", title: "Script starts an agent with approvals off", severity: m[0] === "--full-auto" ? "medium" : "high", category: "Agent permissions",
        agent: /codex/i.test(l) ? "Codex" : /claude/i.test(l) ? "Claude Code" : "Agent", file, line: i + 1, evidence: l.trim().slice(0, 200), suffix: `:${i + 1}`,
        message: `\`${m[0]}\` disables the confirmation step. Anyone running this script gives the agent unchecked access.`,
        fix: "Remove the flag, or only run it inside a throwaway container with no credentials." }));
    }
  });
  return out;
}

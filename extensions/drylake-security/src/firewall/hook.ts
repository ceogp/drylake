/**
 * DryLake Agentic Firewall hook. Bundled to dist/drylake-firewall.js and copied to ~/.drylake/firewall/.
 * Claude Code and Codex run it before (PreToolUse) and after (PostToolUse) each tool call:
 *
 *   node drylake-firewall.js --client claude|codex --event pre|post   (hook JSON on stdin)
 *
 * It never sends anything over the network. Decisions are appended to ~/.drylake/firewall/events.jsonl,
 * which the VS Code extension watches. Any internal error fails open (exit 0) so the agent keeps working.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { type Client, type Verdict, agentMessage, evaluate, inspectOutput, redact } from "./policy";
import { type FirewallEvent, type FirewallPolicy, DEFAULT_POLICY, firewallDir } from "./shared";

const MAX_LOG = 2 * 1024 * 1024;

function arg(name: string, fallback: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

function readStdin(): Promise<string> {
  return new Promise((resolve) => {
    let data = "";
    const done = () => resolve(data);
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (c) => (data += c));
    process.stdin.on("end", done);
    process.stdin.on("error", done);
    setTimeout(done, 4000).unref();
  });
}

function loadPolicy(dir: string): FirewallPolicy {
  try {
    return { ...DEFAULT_POLICY, ...(JSON.parse(readFileSync(path.join(dir, "policy.json"), "utf8")) as Partial<FirewallPolicy>) };
  } catch {
    return DEFAULT_POLICY;
  }
}

function log(dir: string, event: FirewallEvent) {
  try {
    mkdirSync(dir, { recursive: true });
    const file = path.join(dir, "events.jsonl");
    if (existsSync(file) && statSync(file).size > MAX_LOG) renameSync(file, `${file}.1`);
    appendFileSync(file, `${JSON.stringify(event)}\n`);
  } catch {
    /* logging must never break the agent */
  }
}

async function main() {
  const client = (arg("client", "claude") === "codex" ? "codex" : "claude") as Client;
  const phase = arg("event", "pre") === "post" ? "post" : "pre";
  const raw = await readStdin();
  let payload: Record<string, unknown> = {};
  try {
    payload = JSON.parse(raw.replace(/^﻿/, "").trim()) as Record<string, unknown>;
  } catch {
    return 0;
  }
  const dir = firewallDir(os.homedir());
  const policy = loadPolicy(dir);
  if (!policy.enabled) return 0;

  const tool = String(payload.tool_name ?? payload.toolName ?? "");
  const cwd = typeof payload.cwd === "string" ? payload.cwd : process.cwd();
  let v: Verdict =
    phase === "post"
      ? inspectOutput(tool, payload.tool_response ?? payload.tool_output ?? payload.output)
      : evaluate({ tool, input: payload.tool_input ?? payload.input, cwd, home: os.homedir() });

  if (v.action === "allow") {
    if (policy.logAllowed) log(dir, { ts: new Date().toISOString(), client, phase, tool, action: "allow", ruleId: "", severity: "info", title: "", target: "", cwd, session: String(payload.session_id ?? "") });
    return 0;
  }
  if (policy.allowRules.includes(v.ruleId)) v = { ...v, action: "allow" };

  const monitor = policy.mode === "monitor";
  // Codex has no "ask" decision from hooks: escalate or let it through per policy.
  let effective = v.action;
  if (effective === "ask" && client === "codex" && phase === "pre") effective = policy.codexAsk === "deny" ? "deny" : "allow";
  if (monitor) effective = "allow";

  log(dir, {
    ts: new Date().toISOString(),
    client,
    phase,
    tool,
    action: phase === "post" ? "warn" : effective,
    wanted: v.action,
    monitor,
    ruleId: v.ruleId,
    severity: v.severity,
    title: v.title,
    detail: v.detail,
    target: redact(v.target, 200),
    cwd,
    session: String(payload.session_id ?? ""),
  });

  if (phase === "post") {
    if (monitor || v.action === "allow") return 0;
    const message = agentMessage(v, "warn");
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: message } }));
    return 0;
  }

  if (effective === "allow") return 0;
  if (client === "claude") {
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: effective,
        permissionDecisionReason: agentMessage(v, effective === "deny" ? "block" : "ask"),
      },
    }));
    return 0;
  }
  // Codex: exit 2 + stderr blocks the call and shows the reason to the model.
  process.stderr.write(agentMessage(v, "block"));
  return 2;
}

main().then(
  (code) => process.exit(code),
  () => process.exit(0),
);

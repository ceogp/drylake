import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { FIREWALL_SCRIPT, HOOK_MARKER, firewallDir } from "./shared";

/** Tools the Claude Code hook watches. Everything else (Grep, Glob, Task…) passes without a process spawn. */
export const CLAUDE_PRE_MATCHER = "^(Bash|Read|Write|Edit|MultiEdit|NotebookEdit|WebFetch)$|^mcp__";
export const CLAUDE_POST_MATCHER = "^(Read|WebFetch|Bash)$|^mcp__";

type Json = Record<string, unknown>;
type Handler = { type?: string; command?: string; timeout?: number; [k: string]: unknown };
type Group = { matcher?: string; hooks?: Handler[]; [k: string]: unknown };

function q(p: string) {
  const s = p.replace(/\\/g, "/");
  return /[\s()&]/.test(s) ? `"${s}"` : s;
}

/** Shell-neutral command line: works under bash, cmd and PowerShell (bare `node` or a path without quotes when possible). */
export function hookCommand(node: string, script: string, client: "claude" | "codex", event: "pre" | "post") {
  return `${q(node)} ${q(script)} --client ${client} --event ${event}`;
}

const ours = (h: Handler) => typeof h.command === "string" && h.command.includes(HOOK_MARKER);

function strip(groups: unknown): Group[] {
  if (!Array.isArray(groups)) return [];
  return (groups as Group[])
    .map((g) => ({ ...g, hooks: (g.hooks ?? []).filter((h) => !ours(h)) }))
    .filter((g) => (g.hooks ?? []).length > 0);
}

export function hasDryLakeHooks(config: Json): boolean {
  const hooks = (config.hooks ?? {}) as Record<string, Group[]>;
  return Object.values(hooks).some((groups) => Array.isArray(groups) && groups.some((g) => (g.hooks ?? []).some(ours)));
}

export function withoutDryLakeHooks(config: Json): Json {
  const hooks = { ...((config.hooks ?? {}) as Record<string, unknown>) };
  for (const event of Object.keys(hooks)) {
    const kept = strip(hooks[event]);
    if (kept.length) hooks[event] = kept;
    else delete hooks[event];
  }
  const next: Json = { ...config, hooks };
  if (!Object.keys(hooks).length) delete next.hooks;
  return next;
}

export function withClaudeHooks(config: Json, node: string, script: string): Json {
  const base = withoutDryLakeHooks(config);
  const hooks = { ...((base.hooks ?? {}) as Record<string, Group[]>) };
  hooks.PreToolUse = [...(hooks.PreToolUse ?? []), { matcher: CLAUDE_PRE_MATCHER, hooks: [{ type: "command", command: hookCommand(node, script, "claude", "pre"), timeout: 15 }] }];
  hooks.PostToolUse = [...(hooks.PostToolUse ?? []), { matcher: CLAUDE_POST_MATCHER, hooks: [{ type: "command", command: hookCommand(node, script, "claude", "post"), timeout: 15 }] }];
  return { ...base, hooks };
}

export function withCodexHooks(config: Json, node: string, script: string): Json {
  const base = withoutDryLakeHooks(config);
  const hooks = { ...((base.hooks ?? {}) as Record<string, Group[]>) };
  const command = hookCommand(node, script, "codex", "pre");
  hooks.PreToolUse = [...(hooks.PreToolUse ?? []), { matcher: "*", hooks: [{ type: "command", command, commandWindows: command, timeout: 15, statusMessage: "DryLake firewall" }] }];
  return { ...base, hooks };
}

export type Target = { id: "claude" | "codex"; label: string; file: string };

export function targets(home: string): Target[] {
  return [
    { id: "claude", label: "Claude Code", file: path.join(home, ".claude", "settings.json") },
    { id: "codex", label: "Codex", file: path.join(home, ".codex", "hooks.json") },
  ];
}

export function readJson(file: string): Json {
  if (!existsSync(file)) return {};
  const text = readFileSync(file, "utf8").replace(/^﻿/, "");
  if (!text.trim()) return {};
  return JSON.parse(text) as Json;
}

function writeJson(file: string, value: Json) {
  mkdirSync(path.dirname(file), { recursive: true });
  if (existsSync(file) && !existsSync(`${file}.drylake-backup`)) copyFileSync(file, `${file}.drylake-backup`);
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

/** Copy the hook script to a stable path so agent configs survive extension updates. */
export function installScript(bundled: string, home: string): string {
  const dir = firewallDir(home);
  mkdirSync(dir, { recursive: true });
  const dest = path.join(dir, FIREWALL_SCRIPT);
  copyFileSync(bundled, dest);
  return dest;
}

export function enable(target: Target, node: string, script: string) {
  const config = readJson(target.file);
  writeJson(target.file, target.id === "claude" ? withClaudeHooks(config, node, script) : withCodexHooks(config, node, script));
}

export function disable(target: Target) {
  if (!existsSync(target.file)) return;
  const config = readJson(target.file);
  if (hasDryLakeHooks(config)) writeJson(target.file, withoutDryLakeHooks(config));
}

export function isEnabled(target: Target): boolean {
  try {
    return hasDryLakeHooks(readJson(target.file));
  } catch {
    return false;
  }
}

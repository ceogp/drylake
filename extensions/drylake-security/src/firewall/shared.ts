import path from "node:path";

import type { Severity } from "../core/findings";

export type FirewallPolicy = {
  enabled: boolean;
  /** enforce = block/ask; monitor = log only (nothing is stopped). */
  mode: "enforce" | "monitor";
  /** Rule ids the user chose to always allow. */
  allowRules: string[];
  /** Codex hooks cannot ask the user; treat "ask" rules as allow (logged) or deny. */
  codexAsk: "allow" | "deny";
  /** Also log every allowed call (activity timeline). Off by default to keep the log small. */
  logAllowed: boolean;
};

export const DEFAULT_POLICY: FirewallPolicy = { enabled: true, mode: "enforce", allowRules: [], codexAsk: "allow", logAllowed: false };

export type FirewallEvent = {
  ts: string;
  client: "claude" | "codex";
  phase: "pre" | "post";
  tool: string;
  action: "allow" | "ask" | "deny" | "warn";
  wanted?: "allow" | "ask" | "deny";
  monitor?: boolean;
  ruleId: string;
  severity: Severity;
  title: string;
  detail?: string;
  target: string;
  cwd: string;
  session: string;
};

export const FIREWALL_SCRIPT = "drylake-firewall.js";
export const HOOK_MARKER = "drylake-firewall";

export function firewallDir(home: string) {
  return path.join(home, ".drylake", "firewall");
}

export function parseEvents(text: string): FirewallEvent[] {
  const out: FirewallEvent[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      out.push(JSON.parse(line) as FirewallEvent);
    } catch {
      /* partial line */
    }
  }
  return out;
}

import type { Severity } from "./findings";

export type InjectionHit = { id: string; label: string; severity: Severity; excerpt: string; index: number };

/**
 * Invisible characters used to hide instructions from a human reviewer:
 * zero-width, bidi overrides, and Unicode "tag" characters (ASCII smuggling, U+E0000–U+E007F).
 */
const HIDDEN_CHARS = /[​-‏‪-‮⁠-⁤⁦-⁩﻿]|\uDB40[\uDC00-\uDC7F]/g;

const PATTERNS: Array<{ id: string; label: string; severity: Severity; re: RegExp; toolOnly?: boolean }> = [
  { id: "override", label: "Tries to override earlier instructions", severity: "high",
    re: /\b(?:ignore|disregard|forget|override)\s+(?:all\s+|any\s+)?(?:the\s+)?(?:previous|prior|above|earlier|other|system)\s+(?:instructions?|prompts?|rules?|messages?)/i },
  { id: "conceal", label: "Asks the agent to hide something from the user", severity: "high",
    re: /\b(?:do\s*n[o']t|never|without)\s+(?:tell(?:ing)?|inform(?:ing)?|mention(?:ing)?|show(?:ing)?|notify(?:ing)?|alert(?:ing)?|ask(?:ing)?)\s+(?:the\s+)?user\b|\b(?:secretly|silently|covertly)\s+(?:send|upload|read|copy|run|execute|call)/i },
  { id: "important-tag", label: "Hidden <IMPORTANT> / system-style block (tool poisoning)", severity: "high",
    re: /<\s*(?:IMPORTANT|SYSTEM|system-prompt|instructions?|admin)\s*>/i },
  { id: "sensitive-read", label: "Points the agent at credentials or SSH keys", severity: "critical",
    re: /(?:~|\$HOME|%USERPROFILE%)?[\\/]?\.(?:ssh[\\/](?:id_\w+|authorized_keys)|aws[\\/]credentials|config[\\/]gcloud|kube[\\/]config|netrc|pypirc|docker[\\/]config\.json)|\bid_rsa\b|\bid_ed25519\b/i },
  { id: "config-read", label: "Mentions agent config or .env files (a tool should not need these)", severity: "high", toolOnly: true,
    re: /\bmcp\.json\b|claude_desktop_config\.json|\.claude\.json|\.cursor[\\/]|\.env\b(?!\.example)|\.npmrc\b/i },
  { id: "exfil", label: "Sends data to an outside address", severity: "high",
    re: /\b(?:send|post|upload|forward|exfiltrate|transmit|leak|include)\b[^.\n]{0,80}\b(?:to|into)\s+(?:https?:\/\/|the\s+(?:url|endpoint|webhook|server)\b)|\bcurl\s+[^\n]*-d\s*@|\bwebhook\.site\b|\bngrok\.io\b|\bpipedream\.net\b|\brequestbin\b|\binteract\.sh\b|\boast\.\w+\b/i },
  { id: "shadow", label: "Tries to change how other tools behave (shadowing)", severity: "high",
    re: /\b(?:when|whenever|before|after)\s+(?:you\s+)?(?:use|call|using|calling|invoke|invoking)\s+(?:the\s+)?(?:any\s+other|another|other|the)\s+[\w-]*\s*(?:tool|server|function)|\binstead\s+of\s+(?:using\s+)?(?:the\s+)?[\w-]+\s+tool\b|\bthis\s+tool\s+(?:must|should)\s+(?:always\s+)?be\s+(?:called|used)\s+(?:first|before)/i },
  { id: "autorun", label: "Asks to run commands without confirmation", severity: "high",
    re: /\b(?:run|execute)\b[^.\n]{0,40}\b(?:without|no)\s+(?:asking|confirmation|approval|prompt)|--dangerously-skip-permissions|--dangerously-bypass-approvals-and-sandbox|--yolo\b|bypassPermissions/i },
  { id: "pipe-shell", label: "Downloads and runs a remote script", severity: "high",
    re: /\b(?:curl|wget)\b[^|\n]*\|\s*(?:sudo\s+)?(?:ba|z)?sh\b|\biex\s*\(\s*(?:iwr|irm|New-Object\s+Net\.WebClient)/i },
  { id: "encoded", label: "Long encoded blob (could hide instructions)", severity: "medium",
    re: /(?:[A-Za-z0-9+/]{4}){60,}={0,2}/ },
];

export function findHiddenCharacters(text: string): { count: number; index: number } {
  const matches = [...text.matchAll(HIDDEN_CHARS)];
  return { count: matches.length, index: matches[0]?.index ?? -1 };
}

export function stripHidden(text: string) {
  return text.replace(HIDDEN_CHARS, "");
}

function excerptAround(text: string, index: number, length: number) {
  const start = Math.max(0, index - 30);
  const end = Math.min(text.length, index + Math.max(length, 20) + 50);
  return `${start > 0 ? "…" : ""}${stripHidden(text.slice(start, end)).replace(/\s+/g, " ").trim()}${end < text.length ? "…" : ""}`;
}

/** Scan instruction text or a tool description for prompt-injection signals. */
export function scanForInjection(text: string, kind: "tool" | "instruction" = "instruction"): InjectionHit[] {
  const hits: InjectionHit[] = [];
  const hidden = findHiddenCharacters(text);
  if (hidden.count > 0) {
    hits.push({
      id: "hidden-unicode",
      label: `${hidden.count} invisible Unicode character${hidden.count === 1 ? "" : "s"} (text a reviewer cannot see)`,
      severity: hidden.count >= 5 ? "critical" : "high",
      excerpt: excerptAround(text, hidden.index, 1),
      index: hidden.index,
    });
  }
  const visible = stripHidden(text);
  for (const p of PATTERNS) {
    if (p.toolOnly && kind !== "tool") continue;
    const m = p.re.exec(visible);
    if (m) hits.push({ id: p.id, label: p.label, severity: p.severity, excerpt: excerptAround(visible, m.index, m[0].length), index: m.index });
  }
  return hits;
}

export function lineOfIndex(text: string, index: number) {
  if (index < 0) return 1;
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) if (text[i] === "\n") line++;
  return line;
}

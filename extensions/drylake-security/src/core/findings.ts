export type Severity = "critical" | "high" | "medium" | "low" | "info";
export type TabId = "code" | "mcp" | "agent";

export const SEVERITY_ORDER: Severity[] = ["critical", "high", "medium", "low", "info"];

export type Finding = {
  /** Stable id: ruleId + location. Used for ignore lists and fix tracking. */
  id: string;
  tab: TabId;
  ruleId: string;
  title: string;
  severity: Severity;
  /** Short group label, e.g. "Injection", "Secrets", "MCP config". */
  category: string;
  message: string;
  /** What to do about it, in one or two sentences. */
  fix: string;
  /** Redacted evidence. Never contains a secret value. */
  evidence?: string;
  cwe?: string;
  /** Workspace-relative path, or an absolute path outside the workspace (configs in $HOME). */
  file?: string;
  /** Absolute filesystem path when known, used to open the file. */
  absPath?: string;
  /** 1-based line. */
  line?: number;
  column?: number;
  endColumn?: number;
  /** Whether an AI fix makes sense (code or config text we can rewrite). */
  fixable: boolean;
  /** Extra structured data for the panel (server name, tool name, secret name...). */
  meta?: Record<string, string | number | boolean | string[] | undefined>;
};

const PENALTY: Record<Severity, number> = { critical: 30, high: 12, medium: 4, low: 1, info: 0 };

/**
 * 100 = clean. Diminishing returns, so a large repo with many issues still gets a score that moves
 * as you fix things, but any open critical caps the score at 49 (grade D/F) and any open high at 79.
 */
export function scoreFindings(findings: Finding[]): number {
  const penalty = findings.reduce((sum, f) => sum + PENALTY[f.severity], 0);
  let score = Math.round(100 * Math.exp(-penalty / 250));
  if (findings.some((f) => f.severity === "critical")) score = Math.min(score, 49);
  else if (findings.some((f) => f.severity === "high")) score = Math.min(score, 79);
  return Math.max(1, Math.min(100, findings.length ? score : 100));
}

export function gradeForScore(score: number): "A" | "B" | "C" | "D" | "F" {
  if (score >= 90) return "A";
  if (score >= 75) return "B";
  if (score >= 60) return "C";
  if (score >= 40) return "D";
  return "F";
}

export function countBySeverity(findings: Finding[]): Record<Severity, number> {
  const counts: Record<Severity, number> = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const f of findings) counts[f.severity] += 1;
  return counts;
}

export function sortFindings(findings: Finding[]): Finding[] {
  return [...findings].sort((a, b) => {
    const s = SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity);
    if (s !== 0) return s;
    const f = (a.file ?? "").localeCompare(b.file ?? "");
    if (f !== 0) return f;
    return (a.line ?? 0) - (b.line ?? 0);
  });
}

export function lowerSeverity(severity: Severity): Severity {
  const i = SEVERITY_ORDER.indexOf(severity);
  return SEVERITY_ORDER[Math.min(SEVERITY_ORDER.length - 1, i + 1)];
}

/** Keep the first 4 characters so a person can recognise which key it is. */
export function redactValue(value: string): string {
  if (value.length <= 6) return "••••••";
  return `${value.slice(0, 4)}${"•".repeat(Math.min(12, value.length - 4))}`;
}

export function shannonEntropy(value: string): number {
  if (!value) return 0;
  const freq = new Map<string, number>();
  for (const ch of value) freq.set(ch, (freq.get(ch) ?? 0) + 1);
  let h = 0;
  for (const n of freq.values()) {
    const p = n / value.length;
    h -= p * Math.log2(p);
  }
  return h;
}

const PLACEHOLDER = /^(changeme|change_me|password|secret|example|sample|test|dummy|xxx+|\*+|\.\.\.|your[_-].*|<.*>|\$\{.*\}|\{\{.*\}\}|%.*%|null|none|undefined|todo|placeholder|redacted)$/i;

export function looksLikeRealSecret(value: string): boolean {
  const v = value.trim();
  if (v.length < 8) return false;
  if (PLACEHOLDER.test(v)) return false;
  if (/^\$\{?[A-Z_][A-Z0-9_]*\}?$/.test(v)) return false; // $ENV or ${ENV}
  if (/^\$\{(env|input):/.test(v)) return false; // VS Code variable
  if (/process\.env|os\.environ|getenv|System\.getenv/.test(v)) return false;
  if (/^(https?:)?\/\//.test(v) && !/[?&](key|token|secret|api_key|apikey|sig)=/i.test(v)) return false;
  if (/\s/.test(v) && v.split(/\s+/).length > 3) return false; // prose
  return shannonEntropy(v) >= 3.0;
}

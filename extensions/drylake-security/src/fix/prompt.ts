import type { Finding } from "../core/findings";
import { redactInlineSecrets } from "../review/analyze";

export type CodeContext = { startLine: number; endLine: number; code: string; language: string };

const FENCE_LANG: Record<string, string> = { js: "ts", py: "python", go: "go", java: "java", php: "php", rb: "ruby", cs: "csharp", rs: "rust", sh: "bash", docker: "dockerfile", yaml: "yaml", tf: "hcl", json: "json", html: "html", sql: "sql", toml: "toml", md: "markdown" };

export function languageOfFile(file: string | undefined): string {
  const f = (file ?? "").toLowerCase();
  if (f.endsWith(".toml")) return "toml";
  if (f.endsWith(".json") || f.endsWith(".jsonc")) return "json";
  if (f.endsWith(".md") || f.endsWith(".mdc")) return "md";
  return "";
}

/** A prompt a person can hand to their own coding agent. Contains no secret values. */
export function buildFixPrompt(finding: Finding, context?: CodeContext): string {
  const where = finding.file ? `${finding.file}${finding.line ? `:${finding.line}` : ""}` : "(configuration)";
  const lines = [
    `# Fix a security issue found by DryLake`,
    ``,
    `**Issue:** ${finding.title} — ${finding.severity.toUpperCase()}${finding.cwe ? ` (${finding.cwe})` : ""}`,
    `**Where:** \`${where}\``,
    `**Why it matters:** ${finding.message}`,
    `**Recommended fix:** ${finding.fix}`,
  ];
  if (finding.evidence) lines.push(`**Evidence (redacted):** \`${redactInlineSecrets(finding.evidence).replace(/`/g, "'")}\``);
  if (context) {
    const fence = FENCE_LANG[context.language] ?? context.language ?? "";
    lines.push("", `## Code (lines ${context.startLine}–${context.endLine}, secrets redacted)`, "", "```" + fence, context.code, "```");
  }
  lines.push(
    "",
    "## Instructions",
    "- Open the file above and make the smallest change that removes this vulnerability. Keep all other behavior the same.",
    "- Never write a secret value into code, config, or chat. If a secret was hardcoded, replace it with an environment-variable lookup, and remind me to rotate the old value.",
    finding.tab === "code"
      ? "- If the fix needs input validation or a helper, add it next to the code you change and match the project's style."
      : "- This is a configuration file for an AI tool. Change only the setting described; do not remove other servers or settings.",
    "- When done, show the diff and explain the fix in two sentences.",
  );
  return lines.join("\n");
}

export function slugFor(finding: Finding): string {
  return `${finding.ruleId}-${finding.file ?? "config"}-${finding.line ?? 0}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
}

/**
 * The AI only saw redacted text. Put original lines back wherever the AI left a redacted line unchanged,
 * and refuse when redaction markers would otherwise be written into the file.
 */
export function restoreRedactedLines(originalWindow: string, sentWindow: string, replacement: string): { text: string; safe: boolean } {
  const orig = originalWindow.split(/\r?\n/);
  const sent = sentWindow.split(/\r?\n/);
  const map = new Map<string, string>();
  sent.forEach((line, i) => {
    if (line !== orig[i] && orig[i] !== undefined) map.set(line, orig[i]);
  });
  const out = replacement.split(/\r?\n/).map((line) => map.get(line) ?? line);
  const text = out.join("\n");
  return { text, safe: !/<REDACTED>|••••/.test(text) };
}

import { type Finding, looksLikeRealSecret, lowerSeverity, redactValue } from "../core/findings";
import { type Language, type ReviewRule, RULES, languageForPath } from "./rules";

const MAX_LINE = 1500;
const IGNORE_SAME_LINE = /drylake-ignore(?!-next-line)/;
const IGNORE_NEXT_LINE = /drylake-ignore-next-line/;
const TEST_PATH = /(^|[\\/])(test|tests|__tests__|spec|specs|fixtures?|__mocks__|mocks?|examples?|samples?|testdata)([\\/]|$)|\.(test|spec)\.[a-z]+$|_test\.(go|py)$|test_[^\\/]+\.py$/i;
const COMMENT_ONLY: Partial<Record<Language, RegExp>> = {
  js: /^\s*(\/\/|\/?\*)/,
  go: /^\s*(\/\/|\/?\*)/,
  java: /^\s*(\/\/|\/?\*)/,
  cs: /^\s*(\/\/|\/?\*)/,
  rs: /^\s*(\/\/|\/?\*)/,
  php: /^\s*(\/\/|#|\/?\*)/,
  py: /^\s*#/,
  rb: /^\s*#/,
  sh: /^\s*#/,
  yaml: /^\s*#/,
  tf: /^\s*(#|\/\/)/,
  docker: /^\s*#/,
};

/** Languages where a match inside a quoted string is data, not code. */
const STRING_AWARE: ReadonlySet<Language> = new Set<Language>(["js", "py", "go", "java", "cs", "php", "rb", "rs"]);

/** True when `index` sits inside a '…', "…" or `…` literal on this line (ignores ${…} inside templates). */
export function insideStringLiteral(line: string, index: number): boolean {
  let quote: string | null = null;
  let templateDepth = 0;
  for (let i = 0; i < index && i < line.length; i++) {
    const c = line[i];
    if (c === "\\") { i++; continue; }
    if (quote === "`" && c === "$" && line[i + 1] === "{") { templateDepth++; quote = null; i++; continue; }
    if (!quote && templateDepth > 0 && c === "}") { templateDepth--; quote = "`"; continue; }
    if (quote) {
      if (c === quote) quote = null;
    } else if (c === "\"" || c === "'" || c === "`") {
      quote = c;
    }
  }
  return quote !== null;
}

function ruleApplies(rule: ReviewRule, lang: Language) {
  return rule.languages === "*" || rule.languages.includes(lang);
}

export function isTestPath(path: string) {
  return TEST_PATH.test(path);
}

/** Pure: analyze one file's text. `path` is workspace-relative and used for language + ids. */
export function analyzeText(path: string, text: string, rules: ReviewRule[] = RULES): Finding[] {
  const lang = languageForPath(path);
  if (lang === "other" || lang === "env") return [];
  const applicable = rules.filter((r) => ruleApplies(r, lang));
  if (applicable.length === 0) return [];

  const lines = text.split(/\r?\n/);
  const inTest = isTestPath(path);
  const findings: Finding[] = [];
  const seen = new Set<string>();
  const commentRe = COMMENT_ONLY[lang];

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (!raw || raw.length > MAX_LINE) continue;
    if (IGNORE_SAME_LINE.test(raw)) continue;
    if (i > 0 && IGNORE_NEXT_LINE.test(lines[i - 1])) continue;
    const isComment = commentRe ? commentRe.test(raw) : false;

    for (const rule of applicable) {
      // Secrets still count inside comments; code patterns do not.
      if (isComment && rule.category !== "Secrets") continue;
      const m = rule.pattern.exec(raw);
      if (!m) continue;
      if (rule.unless?.test(raw)) continue;
      if (rule.when && !rule.when.test(raw)) continue;
      // `eval(` inside a message string or a test fixture is text, not a call.
      if (rule.category !== "Secrets" && STRING_AWARE.has(lang) && insideStringLiteral(raw, m.index)) continue;

      let evidence = raw.trim();
      if (rule.secretGroup !== undefined) {
        const value = m[rule.secretGroup] ?? "";
        if (rule.id === "secret.hardcoded-credential" && !looksLikeRealSecret(value)) continue;
        evidence = evidence.split(value).join(redactValue(value));
      }
      // Never echo anything that looks like a key in evidence, whatever rule fired.
      evidence = redactInlineSecrets(evidence);
      if (evidence.length > 220) evidence = `${evidence.slice(0, 217)}…`;

      const key = `${rule.id}:${i}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const severity = inTest && rule.category !== "Secrets" ? lowerSeverity(rule.severity) : rule.severity;
      findings.push({
        id: `${rule.id}@${path}:${i + 1}`,
        tab: "code",
        ruleId: rule.id,
        title: rule.title,
        severity,
        category: rule.category,
        message: inTest ? `${rule.message} (In a test or example file.)` : rule.message,
        fix: rule.fix,
        evidence,
        cwe: rule.cwe,
        file: path,
        line: i + 1,
        column: m.index + 1,
        endColumn: m.index + m[0].length + 1,
        fixable: true,
        meta: { language: lang },
      });
    }
  }

  return dedupeOverlappingSecrets(findings);
}

const INLINE_SECRET_PATTERNS = [
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{36,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{50,}\b/g,
  /\b(?:sk|rk)_live_[A-Za-z0-9]{20,}\b/g,
  /\bsk-ant-[A-Za-z0-9_-]{30,}\b/g,
  /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{32,}\b/g,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g,
  /\bAIza[0-9A-Za-z_-]{35}\b/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
];

const CREDENTIAL_ASSIGNMENT = /(\b(?:api[_-]?key|apikey|secret(?:[_-]?key)?|client[_-]?secret|password|passwd|pwd|auth[_-]?token|access[_-]?token|private[_-]?key|token)\b["']?\s*(?::|=|:=|=>)\s*["'`])([^"'`\s]{6,})(["'`])/gi;
const URL_PASSWORD = /(\b[a-z][a-z0-9+.-]*:\/\/[^:\s/"'@]+:)([^@\s"']{3,})(@)/gi;

/** True when the value has the shape of a known provider key (GitHub, AWS, Stripe, OpenAI...). */
export function isKnownTokenFormat(value: string): boolean {
  return INLINE_SECRET_PATTERNS.some((re) => {
    re.lastIndex = 0;
    const hit = re.test(value);
    re.lastIndex = 0;
    return hit;
  });
}

export function redactInlineSecrets(text: string): string {
  let out = text;
  for (const re of INLINE_SECRET_PATTERNS) out = out.replace(re, (v) => redactValue(v));
  out = out.replace(CREDENTIAL_ASSIGNMENT, (all, pre: string, value: string, post: string) =>
    looksLikeRealSecret(value) ? `${pre}<REDACTED>${post}` : all);
  out = out.replace(URL_PASSWORD, (_all, pre: string, _value: string, post: string) => `${pre}<REDACTED>${post}`);
  return out;
}

/** When a specific key rule and the generic credential rule both hit a line, keep the specific one. */
function dedupeOverlappingSecrets(findings: Finding[]): Finding[] {
  const specificLines = new Set(
    findings.filter((f) => f.ruleId.startsWith("secret.") && f.ruleId !== "secret.hardcoded-credential").map((f) => `${f.file}:${f.line}`),
  );
  return findings.filter((f) => !(f.ruleId === "secret.hardcoded-credential" && specificLines.has(`${f.file}:${f.line}`)));
}

/** Text to hand to an AI: a numbered window around the finding, with secrets redacted. */
export function codeWindow(text: string, line: number, radius = 12) {
  const lines = text.split(/\r?\n/);
  const start = Math.max(1, line - radius);
  const end = Math.min(lines.length, line + radius);
  const slice = lines.slice(start - 1, end).map((l) => redactInlineSecrets(l));
  return { startLine: start, endLine: end, code: slice.join("\n") };
}

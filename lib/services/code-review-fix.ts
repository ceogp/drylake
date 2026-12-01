import { z } from "zod";

import { generateAiText } from "@/lib/services/ai-text";

export const codeReviewFixInputSchema = z.object({
  finding: z.object({
    ruleId: z.string().trim().min(1).max(120),
    title: z.string().trim().min(1).max(300),
    severity: z.enum(["critical", "high", "medium", "low", "info"]),
    category: z.string().trim().max(80).optional(),
    cwe: z.string().trim().max(20).optional(),
    message: z.string().trim().max(2000),
    fix: z.string().trim().max(1000),
    tab: z.enum(["code", "mcp", "agent"]).default("code"),
  }),
  file: z.object({
    path: z.string().trim().max(500),
    language: z.string().trim().max(40).default("text"),
  }),
  window: z.object({
    startLine: z.number().int().min(1),
    endLine: z.number().int().min(1),
    code: z.string().max(24_000),
  }),
  focusLine: z.number().int().min(1),
  sourceClient: z.string().trim().max(40).optional(),
}).strict();

export type CodeReviewFixInput = z.infer<typeof codeReviewFixInputSchema>;

const fixSchema = z.object({
  summary: z.string().min(1).max(300),
  explanation: z.string().min(1).max(2000),
  replacement: z.string().max(30_000),
  confidence: z.enum(["high", "medium", "low"]),
});

export type CodeReviewFix = z.infer<typeof fixSchema>;

const jsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["summary", "explanation", "replacement", "confidence"],
  properties: {
    summary: { type: "string", description: "One sentence: what the fix changes." },
    explanation: { type: "string", description: "Two to four sentences: why the original was unsafe and why this is safe." },
    replacement: { type: "string", description: "The full rewritten code window, same line range, no line numbers, no markdown fences." },
    confidence: { type: "string", enum: ["high", "medium", "low"] },
  },
} as const;

const systemPrompt = [
  "You are DryLake's security fix engine. You receive one security finding and a window of code or configuration around it.",
  "Return a corrected version of the ENTIRE window. It replaces the original lines exactly, so:",
  "- Keep every line that does not need to change byte-for-byte identical, including indentation and lines containing <REDACTED>.",
  "- Never output a secret value. Values shown as <REDACTED> or with bullet characters were removed on purpose; when the fix is to stop hardcoding a secret, replace the literal with an environment-variable lookup appropriate to the language.",
  "- Make the smallest change that removes the vulnerability without changing behavior. Do not refactor, rename, or reformat unrelated code.",
  "- Do not add imports outside the window unless unavoidable; if the fix needs one that is not visible, mention it in the explanation and use a fully qualified call where possible.",
  "- For JSON/TOML configuration of AI tools (MCP servers, Claude/Codex/editor settings), change only the risky setting and keep the file valid.",
  "- If you cannot fix it safely inside this window, return the window unchanged with confidence \"low\" and explain what the developer must do.",
  "Return JSON only.",
].join("\n");

function parseJson(text: string): unknown {
  const first = text.indexOf("{");
  const last = text.lastIndexOf("}");
  if (first < 0 || last <= first) throw new Error("DryLake AI returned an invalid fix.");
  return JSON.parse(text.slice(first, last + 1));
}

export async function generateCodeReviewFix(input: CodeReviewFixInput, options: { model?: string }): Promise<CodeReviewFix> {
  const numbered = input.window.code
    .split("\n")
    .map((line, i) => `${String(input.window.startLine + i).padStart(5, " ")} | ${line}`)
    .join("\n");
  const rawText = await generateAiText({
    taskLabel: "Code review fix",
    model: options.model,
    systemPrompt,
    userPrompt: [
      `Finding: ${input.finding.title} (${input.finding.severity}${input.finding.cwe ? `, ${input.finding.cwe}` : ""}, rule ${input.finding.ruleId})`,
      `Why it is a problem: ${input.finding.message}`,
      `Recommended direction: ${input.finding.fix}`,
      `File: ${input.file.path} (${input.file.language}). The issue is on line ${input.focusLine}.`,
      "",
      "Code window (line numbers are for reference only; do NOT include them in the replacement):",
      numbered,
    ].join("\n"),
    textFormat: { type: "json_schema", name: "DryLakeCodeFix", schema: jsonSchema as unknown as Record<string, unknown>, strict: true },
  });
  const fix = fixSchema.parse(parseJson(rawText));
  // Strip accidental fences / line numbers.
  let replacement = fix.replacement.replace(/^```[\w-]*\n?/, "").replace(/\n?```\s*$/, "");
  if (replacement.split("\n").every((l) => /^\s*\d+\s\|\s?/.test(l) || l === "")) {
    replacement = replacement.split("\n").map((l) => l.replace(/^\s*\d+\s\|\s?/, "")).join("\n");
  }
  return { ...fix, replacement };
}

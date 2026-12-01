import type { Finding } from "../core/findings";

/** OpenAI-compatible chat endpoint: Ollama (/v1), LM Studio, llama.cpp server, vLLM, LocalAI… */
export type LlmConfig = { baseUrl: string; model: string; apiKey?: string; timeoutMs?: number };

export const LOCAL_ENDPOINTS = [
  { name: "Ollama", baseUrl: "http://127.0.0.1:11434/v1", models: "http://127.0.0.1:11434/api/tags" },
  { name: "LM Studio", baseUrl: "http://127.0.0.1:1234/v1", models: "http://127.0.0.1:1234/v1/models" },
  { name: "llama.cpp / vLLM", baseUrl: "http://127.0.0.1:8080/v1", models: "http://127.0.0.1:8080/v1/models" },
];

/** True for endpoints on this machine or a private network: code context is only sent to these. */
export function isLocalEndpoint(baseUrl: string) {
  try {
    const h = new URL(baseUrl).hostname;
    return /^(localhost|127\.\d+\.\d+\.\d+|\[?::1\]?|0\.0\.0\.0|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|host\.docker\.internal)$/.test(h) || h.endsWith(".local");
  } catch {
    return false;
  }
}

export async function chat(cfg: LlmConfig, messages: Array<{ role: "system" | "user"; content: string }>): Promise<string> {
  const res = await fetch(`${cfg.baseUrl.replace(/\/+$/, "")}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}) },
    body: JSON.stringify({ model: cfg.model, messages, temperature: 0, stream: false }),
    signal: AbortSignal.timeout(cfg.timeoutMs ?? 120_000),
  });
  if (!res.ok) throw new Error(`Local model returned HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return data.choices?.[0]?.message?.content ?? "";
}

export async function discoverLocalModels(): Promise<Array<{ provider: string; baseUrl: string; models: string[] }>> {
  const found: Array<{ provider: string; baseUrl: string; models: string[] }> = [];
  for (const ep of LOCAL_ENDPOINTS) {
    try {
      const res = await fetch(ep.models, { signal: AbortSignal.timeout(1500) });
      if (!res.ok) continue;
      const data = (await res.json()) as { models?: Array<{ name: string }>; data?: Array<{ id: string }> };
      const models = data.models?.map((m) => m.name) ?? data.data?.map((m) => m.id) ?? [];
      if (models.length) found.push({ provider: ep.name, baseUrl: ep.baseUrl, models });
    } catch {
      /* not running */
    }
  }
  return found;
}

export type Triage = {
  verdict: "real" | "false_positive" | "unsure";
  confidence: number;
  reason: string;
  /** Rewritten code window when the model proposes a fix (same line range). */
  replacement?: string;
};

export const TRIAGE_SYSTEM = [
  "You are DryLake's local security agent. You review ONE finding from a security scanner inside the user's editor.",
  "Decide if it is a real, exploitable issue in this context or a false positive, and if real, propose the smallest safe fix.",
  "Respect the user's past decisions shown as examples: they reflect how this user and project work.",
  "Never output secret values. Values shown as <REDACTED> or with bullets were removed on purpose.",
  'Reply with JSON only: {"verdict":"real"|"false_positive"|"unsure","confidence":0..1,"reason":"one or two sentences","replacement":"full rewritten code window or empty string"}',
  "The replacement must cover exactly the same lines as the window, keep unchanged lines byte-for-byte, and contain no line numbers or markdown fences.",
].join("\n");

export function triagePrompt(f: Finding, window: { startLine: number; code: string } | undefined, examples: string[]) {
  return [
    `Finding: ${f.title} [${f.severity}${f.cwe ? `, ${f.cwe}` : ""}] rule ${f.ruleId}`,
    `Where: ${f.file ?? "(config)"}${f.line ? `:${f.line}` : ""}`,
    `Scanner says: ${f.message}`,
    `Suggested direction: ${f.fix}`,
    f.evidence ? `Evidence: ${f.evidence}` : "",
    examples.length ? `\nThis user's past decisions for this rule:\n${examples.join("\n")}` : "",
    window ? `\nCode window starting at line ${window.startLine}:\n${window.code}` : "",
  ].filter(Boolean).join("\n");
}

export function parseTriage(text: string): Triage | undefined {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return undefined;
  try {
    const raw = JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
    const verdict = raw.verdict === "real" || raw.verdict === "false_positive" ? raw.verdict : "unsure";
    const confidence = Math.max(0, Math.min(1, Number(raw.confidence ?? 0.5) || 0.5));
    const replacement = typeof raw.replacement === "string" && raw.replacement.trim() ? raw.replacement.replace(/^```[\w-]*\n?/, "").replace(/\n?```\s*$/, "") : undefined;
    return { verdict, confidence, reason: String(raw.reason ?? "").slice(0, 600), replacement: verdict === "real" ? replacement : undefined };
  } catch {
    return undefined;
  }
}

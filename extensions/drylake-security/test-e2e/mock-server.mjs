// Local stand-in for drylake.xupracorp.com used by end-to-end tests and recorded demos.
// Sign-in and plans are simulated; /api/v1/review/fix calls the real Claude API (key from drylake/.env)
// with the same system prompt as lib/services/code-review-fix.ts.
import http from "node:http";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";

const TOKEN = "e2e-" + randomBytes(12).toString("hex");

function readEnv(file) {
  const out = {};
  try {
    for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
      const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
      if (m) out[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
    }
  } catch { /* none */ }
  return out;
}

const SYSTEM = [
  "You are DryLake's security fix engine. You receive one security finding and a window of code or configuration around it.",
  "Return a corrected version of the ENTIRE window. It replaces the original lines exactly, so:",
  "- Keep every line that does not need to change byte-for-byte identical, including indentation and lines containing <REDACTED>.",
  "- Never output a secret value. Values shown as <REDACTED> or with bullet characters were removed on purpose; when the fix is to stop hardcoding a secret, replace the literal with an environment-variable lookup appropriate to the language.",
  "- Make the smallest change that removes the vulnerability without changing behavior. Do not refactor, rename, or reformat unrelated code.",
  "- For JSON/TOML configuration of AI tools (MCP servers, Claude/Codex/editor settings), change only the risky setting and keep the file valid.",
  "Return JSON only, with keys: summary (one sentence), explanation (2-4 sentences), replacement (the full rewritten window, no line numbers, no markdown fences), confidence (high|medium|low).",
].join("\n");

export function startMockServer({ port = 4789, envFile, approveAfterMs = 2500, email = "dana@acme.dev", plan = "pro" } = {}) {
  const env = readEnv(envFile);
  const state = { plan, email, requests: new Map(), events: [], fixes: 0 };

  const json = (res, status, body) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  };
  const body = (req) => new Promise((resolve) => {
    let b = "";
    req.on("data", (d) => (b += d));
    req.on("end", () => { try { resolve(b ? JSON.parse(b) : {}); } catch { resolve({}); } });
  });
  const authed = (req) => req.headers["x-xupra-extension-token"] === TOKEN;
  const account = () => ({ ok: true, user: { email: state.email }, organization: { id: "org_e2e", name: "Acme", tier: state.plan }, plan: state.plan });

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://127.0.0.1:${port}`);
    const p = url.pathname;
    try {
      if (p === "/api/v1/extension/connect/start" && req.method === "POST") {
        const id = "req_" + randomBytes(6).toString("hex");
        state.requests.set(id, { pollToken: randomBytes(16).toString("hex"), at: Date.now() });
        const r = state.requests.get(id);
        return json(res, 201, { ok: true, requestId: id, pollToken: r.pollToken, expiresAt: new Date(Date.now() + 9e5).toISOString(), editor: "vscode" });
      }
      if (p === "/api/v1/extension/connect/poll") {
        const r = state.requests.get(url.searchParams.get("requestId"));
        if (!r) return json(res, 404, { ok: false, error: { message: "not found" } });
        if (req.headers["x-xupra-connect-poll-token"] !== r.pollToken) return json(res, 401, { ok: false, error: { message: "bad poll token" } });
        if (Date.now() - r.at < approveAfterMs) return json(res, 200, { ok: true, status: "pending" });
        // Same shape as production: token is an object { token, expiresAt }.
        return json(res, 200, { ...account(), status: "approved", token: { token: TOKEN, expiresAt: new Date(Date.now() + 30 * 864e5).toISOString() } });
      }
      if (p === "/api/v1/extension/account") {
        if (!authed(req)) return json(res, 401, { ok: false, error: { message: "Sign in again." } });
        return json(res, 200, account());
      }
      if (p === "/api/v1/security/audit" && req.method === "POST") {
        if (!authed(req)) return json(res, 401, { ok: false, error: { message: "auth" } });
        if (state.plan !== "enterprise" && state.plan !== "security_pro") return json(res, 403, { ok: false, error: { message: "Enterprise only" } });
        const b = await body(req);
        state.events.push(...(b.events ?? []));
        return json(res, 200, { ok: true, recorded: (b.events ?? []).length });
      }
      if (p === "/api/v1/review/fix" && req.method === "POST") {
        if (!authed(req)) return json(res, 401, { ok: false, error: { message: "auth" } });
        if (state.plan === "free") return json(res, 403, { ok: false, error: { message: "Fix with DryLake AI is part of Pro ($10/month)." } });
        const b = await body(req);
        const key = process.env.ANTHROPIC_API_KEY || env.ANTHROPIC_API_KEY;
        if (!key) return json(res, 500, { ok: false, error: { message: "No ANTHROPIC_API_KEY for the test server." } });
        const numbered = String(b.window?.code ?? "").split("\n").map((l, i) => `${String((b.window?.startLine ?? 1) + i).padStart(5)} | ${l}`).join("\n");
        const ai = await fetch(`${env.ANTHROPIC_BASE_URL || "https://api.anthropic.com"}/v1/messages`, {
          method: "POST",
          headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
          body: JSON.stringify({
            model: env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
            max_tokens: 4000,
            system: SYSTEM,
            messages: [{ role: "user", content: [
              `Finding: ${b.finding?.title} (${b.finding?.severity}, ${b.finding?.cwe ?? ""}, rule ${b.finding?.ruleId})`,
              `Why: ${b.finding?.message}`,
              `Direction: ${b.finding?.fix}`,
              `File: ${b.file?.path} (${b.file?.language}). Issue on line ${b.focusLine}.`,
              "", "Code window:", numbered,
            ].join("\n") }],
          }),
        });
        const data = await ai.json();
        if (!ai.ok) return json(res, 502, { ok: false, error: { message: `Claude API: ${data?.error?.message ?? ai.status}` } });
        const text = (data.content ?? []).filter((c) => c.type === "text").map((c) => c.text).join("");
        const fix = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
        fix.replacement = String(fix.replacement ?? "").replace(/^```[\w-]*\n?/, "").replace(/\n?```\s*$/, "");
        state.fixes++;
        return json(res, 200, { ok: true, fix, model: data.model });
      }
      // Stand-in for a local OpenAI-compatible model (Ollama / LM Studio). Deterministic, so tests are stable.
      if (p === "/v1/models") return json(res, 200, { data: [{ id: "hermes3" }] });
      if (p === "/v1/chat/completions" && req.method === "POST") {
        const b = await body(req);
        const prompt = String(b.messages?.at(-1)?.content ?? "");
        state.llmCalls = (state.llmCalls ?? 0) + 1;
        const m = /Code window starting at line \d+:\n([\s\S]*)$/.exec(prompt);
        const code = m ? m[1] : "";
        const isCmdInj = /rule js\.command-injection/.test(prompt) && /agent-new\.ts/.test(prompt);
        const content = isCmdInj
          ? JSON.stringify({ verdict: "real", confidence: 0.93, reason: "The folder name from the caller reaches a shell via exec().", replacement: code.replace("import { exec } from \"child_process\";", "import { execFile } from \"child_process\";").replace("exec(`ls ${d}`)", "execFile(\"ls\", [d])") })
          : JSON.stringify({ verdict: "false_positive", confidence: 0.6, reason: "Test fixture value, not reachable from user input.", replacement: "" });
        return json(res, 200, { choices: [{ message: { role: "assistant", content } }] });
      }
      if (p === "/__plan" && req.method === "POST") {
        const b = await body(req);
        state.plan = b.plan ?? state.plan;
        return json(res, 200, { ok: true, plan: state.plan });
      }
      if (p === "/__state") return json(res, 200, { ok: true, plan: state.plan, events: state.events, fixes: state.fixes, llmCalls: state.llmCalls ?? 0 });
      if (p === "/extensions/connect") {
        res.writeHead(200, { "Content-Type": "text/html" });
        return res.end("<h1>DryLake</h1><p>Approved. Return to VS Code.</p>");
      }
      return json(res, 404, { ok: false, error: { message: `No route ${p}` } });
    } catch (error) {
      return json(res, 500, { ok: false, error: { message: String(error?.message ?? error) } });
    }
  });

  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve({ server, state })));
}

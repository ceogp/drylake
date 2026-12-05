// Web scanner API used by /scan. Signed-in DryLake accounts only. Content is analyzed in memory and never stored or logged.
import { getCurrentAppContext } from "@/lib/services/current-user";
import { recordExtensionUsageEventBestEffort } from "@/lib/services/extension-usage-events";
import { analyzeText } from "@/extensions/drylake-security/src/review/analyze";
import { checkAction } from "@/extensions/drylake-security/src/firewall/check-action";
import { vibeCheck } from "@/extensions/drylake-security/src/vibe/check";
import { quantumCheck } from "@/extensions/drylake-security/src/quantum/check";
import { checkConfig, report } from "@/lib/services/remote-mcp";

export const dynamic = "force-dynamic";

const MAX_BYTES = 100_000;
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 20;
const hits = new Map<string, number[]>();

function limited(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < WINDOW_MS)) hits.delete(k);
  return recent.length > MAX_PER_WINDOW;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}

const CONFIG_NAME = /(\.json|\.jsonc|\.toml|\.md|\.mdc|cursorrules|windsurfrules)$/i;

export async function POST(request: Request) {
  // Registration is required for every DryLake feature, including the web scanner.
  const context = await getCurrentAppContext().catch(() => null);
  if (!context) return json({ error: "Create a free DryLake account (or sign in) to scan.", signIn: "/sign-up?redirect_url=%2Fscan" }, 401);
  if (limited(context.user.id)) return json({ error: "Too many scans. Wait a minute, or install the free extension for unlimited scans." }, 429);
  void recordExtensionUsageEventBestEffort({
    organizationId: context.organization.id,
    actorUserId: context.user.id,
    event: { eventName: "web_scan", actionType: "scan", metadata: { source: "web_scanner" } },
  });

  let input: { mode?: string; filename?: string; content?: string };
  try {
    input = await request.json();
  } catch {
    return json({ error: "Invalid request." }, 400);
  }
  const content = String(input.content ?? "");
  const filename = String(input.filename ?? "").trim().slice(0, 200) || (input.mode === "config" ? "mcp.json" : input.mode === "vibe" ? "supabase/migrations/init.sql" : input.mode === "quantum" ? "crypto.ts" : "snippet.js");
  if (!content.trim()) return json({ error: input.mode === "command" ? "Paste a command first." : "Paste some code or a config file first." }, 400);
  if (Buffer.byteLength(content) > MAX_BYTES) return json({ error: "That's over 100 KB. Install the free extension to scan whole projects." }, 413);

  try {
    if (input.mode === "command") {
      const r = checkAction({ command: content.slice(0, 5000) });
      const findings = r.decision === "allow" ? [] : [{
        id: "cmd", tab: "agent" as const, ruleId: r.rule ?? "", title: r.title ?? "", severity: r.severity ?? "high", category: "Agentic Firewall",
        message: r.reason ?? "", fix: r.decision === "deny" ? "DryLake's Agentic Firewall blocks this before Claude Code or Codex can run it." : "DryLake's Agentic Firewall stops and asks you before the agent runs this.", fixable: false,
      }];
      return json({ filename: "command", decision: r.decision, ...report(findings) });
    }
    if (input.mode === "quantum") {
      const r = quantumCheck([{ path: filename.replace(/\\/g, "/"), text: content }]);
      return json({ filename, verdict: r.verdict, inventory: r.inventory, ...report(r.findings) });
    }
    if (input.mode === "vibe") {
      // One pasted file: .gitignore status is unknown, so skip that rule.
      const r = vibeCheck([{ path: filename.replace(/\\/g, "/"), text: content }]);
      return json({ filename, verdict: r.verdict, ...report(r.findings.filter((f) => f.ruleId !== "vibe.env-not-ignored" && f.ruleId !== "vibe.rls-unverified")) });
    }
    const findings = input.mode === "config" || (input.mode !== "code" && CONFIG_NAME.test(filename))
      ? checkConfig(filename, content)
      : analyzeText(filename, content);
    return json({ filename, ...report(findings) });
  } catch (error) {
    return json({ error: `Could not read that file: ${error instanceof Error ? error.message : "parse error"}` }, 422);
  }
}

import type { Metadata } from "next";

import { requireCompletedOnboardingAppContextForPage } from "@/lib/services/current-user";
import { getEntitlementsForOrganization } from "@/lib/services/entitlements";
import { listSecurityAuditEvents } from "@/lib/services/security-audit";
import { SECURITY_PLAN_LABEL, securityPlanForTier } from "@/lib/services/security-plan";

export const metadata: Metadata = {
  title: "Security audit log",
  description: "Every DryLake scan, fix, approval and seal across your organization.",
};
export const dynamic = "force-dynamic";

const ACTION_LABEL: Record<string, string> = {
  "scan.completed": "Scan completed",
  "finding.fix_requested": "Fix sent to own AI",
  "finding.fixed": "Fixed with DryLake AI",
  "finding.ai_fix_generated": "AI fix generated",
  "finding.ignored": "Finding ignored",
  "mcp.tools_inspected": "MCP tools inspected",
  "mcp.tools_approved": "MCP tools approved",
  "mcp.tool_changed": "MCP tool changed after approval",
  "secret.sealed": "Secret sealed",
  "agent.audit_run": "Agent audit run",
  "firewall.enabled": "Agentic Firewall turned on",
  "firewall.blocked": "Agent action blocked by firewall",
  "firewall.hijack_detected": "Prompt-injection hijack attempt",
  "vibe.checked": "App Security Check run",
  "quantum.checked": "Quantum-Safe Crypto Check run",
};

const ACTION_TONE: Record<string, string> = {
  "mcp.tool_changed": "border-rose-500/60 bg-rose-500/10 text-rose-200",
  "finding.ignored": "border-amber-500/50 bg-amber-500/10 text-amber-200",
  "finding.fixed": "border-emerald-500/50 bg-emerald-500/10 text-emerald-200",
  "mcp.tools_approved": "border-emerald-500/50 bg-emerald-500/10 text-emerald-200",
  "secret.sealed": "border-sky-500/50 bg-sky-500/10 text-sky-200",
  "firewall.blocked": "border-rose-500/60 bg-rose-500/10 text-rose-200",
  "firewall.hijack_detected": "border-rose-500/60 bg-rose-500/10 text-rose-200",
};

function detail(meta: Record<string, unknown>) {
  const skip = new Set(["workspaceHash", "editor", "extensionVersion", "occurredAt"]);
  return Object.entries(meta)
    .filter(([k, v]) => !skip.has(k) && v !== null && v !== "")
    .map(([k, v]) => `${k}: ${String(v)}`)
    .join(" · ");
}

export default async function SecurityAuditPage() {
  const context = await requireCompletedOnboardingAppContextForPage("/app/security/audit");
  const { resolved } = await getEntitlementsForOrganization(context.organization.id);
  const plan = securityPlanForTier(resolved.plan);
  const isAdmin = ["owner", "admin"].includes(context.activeMembership.role);

  if (plan !== "enterprise" || !isAdmin) {
    return (
      <main className="min-h-screen bg-[#090a0a] px-5 py-16 text-zinc-100 md:px-8">
        <section className="mx-auto max-w-3xl rounded-xl border border-zinc-800 bg-[#111414] p-8">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-fuchsia-300">Enterprise</p>
          <h1 className="mt-3 text-3xl font-semibold text-zinc-50">Security audit log</h1>
          <p className="mt-4 text-base leading-7 text-zinc-300">
            {plan !== "enterprise"
              ? `Your organization is on ${SECURITY_PLAN_LABEL[plan]}. The audit log records every scan, fix, MCP approval, and sealed secret across your team, with CSV and JSON export. It is part of Enterprise at $40 a month.`
              : "Only organization owners and admins can read the audit log."}
          </p>
          {plan !== "enterprise" ? (
            <a className="mt-6 inline-flex rounded border border-fuchsia-400 bg-fuchsia-400 px-5 py-3 text-sm font-semibold text-zinc-950 hover:bg-fuchsia-300" href="/billing?required=security_pro&returnPath=/app/security/audit">
              Upgrade to Enterprise
            </a>
          ) : null}
        </section>
      </main>
    );
  }

  const rows = await listSecurityAuditEvents(context.organization.id, { days: 30, limit: 500 });
  const counts = rows.reduce<Record<string, number>>((acc, r) => ({ ...acc, [r.action]: (acc[r.action] ?? 0) + 1 }), {});
  const people = new Set(rows.map((r) => r.actor).filter(Boolean)).size;
  const tiles = [
    { label: "Events (30 days)", value: rows.length },
    { label: "People", value: people },
    { label: "Fixes", value: (counts["finding.fixed"] ?? 0) + (counts["finding.fix_requested"] ?? 0) },
    { label: "Tool changes caught", value: counts["mcp.tool_changed"] ?? 0 },
  ];

  return (
    <main className="min-h-screen bg-[#090a0a] px-5 py-12 text-zinc-100 md:px-8">
      <section className="mx-auto flex w-full max-w-6xl flex-col gap-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-fuchsia-300">Enterprise · {context.organization.name}</p>
            <h1 className="mt-2 text-4xl font-semibold text-zinc-50">Security audit log</h1>
            <p className="mt-2 text-sm text-zinc-400">Scans, fixes, approvals and seals from every DryLake extension in your organization. Code and secret values are never recorded.</p>
          </div>
          <div className="flex gap-2">
            <a className="rounded border border-zinc-700 bg-zinc-950 px-4 py-2 text-sm font-semibold hover:border-fuchsia-400" href="/api/v1/security/audit?format=csv&days=90&limit=10000">Export CSV</a>
            <a className="rounded border border-zinc-700 bg-zinc-950 px-4 py-2 text-sm font-semibold hover:border-fuchsia-400" href="/api/v1/security/audit?format=json&days=90&limit=10000">Export JSON</a>
          </div>
        </header>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {tiles.map((t) => (
            <div key={t.label} className="rounded-lg border border-zinc-800 bg-[#111414] p-5">
              <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-zinc-500">{t.label}</p>
              <p className="mt-2 text-3xl font-semibold text-zinc-50">{t.value}</p>
            </div>
          ))}
        </div>

        <div className="overflow-x-auto rounded-lg border border-zinc-800 bg-[#111414]">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-zinc-800 font-mono text-[11px] uppercase tracking-[0.14em] text-zinc-500">
              <tr>
                <th className="px-4 py-3">Time</th>
                <th className="px-4 py-3">Who</th>
                <th className="px-4 py-3">Event</th>
                <th className="px-4 py-3">Subject</th>
                <th className="px-4 py-3">Details</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td className="px-4 py-10 text-center text-zinc-500" colSpan={5}>
                    No events yet. They appear here as your team scans and fixes in VS Code or Cursor.
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.id} className="border-b border-zinc-900 last:border-0">
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-zinc-400">{new Date(r.createdAt).toLocaleString("en-US", { timeZone: "UTC" })} UTC</td>
                    <td className="px-4 py-3 text-zinc-300">{r.actor ?? "—"}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex rounded border px-2 py-1 text-xs font-semibold ${ACTION_TONE[r.action] ?? "border-zinc-700 bg-zinc-900 text-zinc-300"}`}>
                        {ACTION_LABEL[r.action] ?? r.action}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-zinc-300">{r.entityId}</td>
                    <td className="px-4 py-3 text-xs text-zinc-400">{detail(r.metadata)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}

import type { Metadata } from "next";

import { canonical } from "@/lib/seo";

import { getConfiguredAppUrlForPath } from "@/lib/site-hosts";

export const metadata: Metadata = {
  alternates: { canonical: canonical("/pricing") },
  title: "Pricing",
  description:
    "DryLake is free with an account: the Quantum-Safe Crypto Check, code review, MCP and agent security scans, and fixes through your own AI. Pro is $10/month for DryLake AI fixes. Enterprise is $40/month for the audit log and Agent ID.",
};

type Plan = {
  id: "free" | "pro" | "enterprise";
  name: string;
  price: string;
  per: string;
  pitch: string;
  cta: string;
  accent: string;
  items: string[];
};

const plans: Plan[] = [
  {
    id: "free",
    name: "Free",
    price: "$0",
    per: "with a free account",
    pitch: "Find every issue. Fix with the AI you already use.",
    cta: "Create free account",
    accent: "border-zinc-700",
    items: [
      "Quantum-Safe Crypto Check: every RSA, ECC and Diffie-Hellman use, plus broken crypto, with an algorithm inventory",
      "Code review: 60+ security rules (injection, secrets, crypto, XSS, SSRF, CI, IaC)",
      "MCP security: every server in VS Code, Cursor, Claude Code, Claude Desktop, Windsurf, Codex, Gemini CLI",
      "Live MCP tool inspection with tool pinning and rug-pull detection",
      "Agent security: Claude bypass mode, Codex sandbox, Copilot auto-approve, poisoned rules files",
      "Fix with my AI: one-click handoff to Claude Code, Cursor, or Copilot",
      "Seal secrets into a local AES-256-GCM vault",
    ],
  },
  {
    id: "pro",
    name: "Pro · AI Fix",
    price: "$10",
    per: "per month",
    pitch: "DryLake AI writes the fix. You approve the diff. Try it free for 7 days.",
    cta: "Start 7-day free trial",
    accent: "border-emerald-400",
    items: [
      "7-day free trial, cancel anytime",
      "Everything in Free",
      "Fix with DryLake AI for crypto, code, MCP configs, and agent settings",
      "Diff preview, nothing changes until you click Apply",
      "Only a redacted code window leaves your machine",
      "Remediation plans from redacted scan reports",
    ],
  },
  {
    id: "enterprise",
    name: "Enterprise",
    price: "$40",
    per: "per month",
    pitch: "Prove what happened across your team.",
    cta: "Start Enterprise",
    accent: "border-fuchsia-400",
    items: [
      "Everything in Pro",
      "Organization audit log: crypto checks, scans, fixes, ignores, MCP approvals, sealed secrets",
      "CSV and JSON export for your SIEM or compliance review",
      "Agent ID: a named owner and approval record for every MCP server",
      "Alerts in the log when an approved MCP tool changes",
      "Team baseline and policy",
    ],
  },
];

const matrix: Array<[string, boolean | string, boolean | string, boolean | string]> = [
  ["Quantum-Safe Crypto Check + algorithm inventory", true, true, true],
  ["Code review (workspace, changed files, on save)", true, true, true],
  ["MCP server inventory and risk checks", true, true, true],
  ["Live tool inspection + rug-pull pinning", true, true, true],
  ["Agent permission and instruction-file checks", true, true, true],
  ["Fix with my AI (Claude Code / Cursor / Copilot)", true, true, true],
  ["Seal secrets", true, true, true],
  ["Fix with DryLake AI + diff preview", false, true, true],
  ["Organization audit log + export", false, false, true],
  ["Agent ID owners and approvals", false, false, true],
];

function Cell({ value }: { value: boolean | string }) {
  if (value === true) return <span className="text-emerald-300">●</span>;
  if (value === false) return <span className="text-zinc-700">—</span>;
  return <span className="text-zinc-300">{value}</span>;
}

export default function PricingPage() {
  const installHref = getConfiguredAppUrlForPath("/extensions/install");
  const joinHref = getConfiguredAppUrlForPath("/sign-up", "redirect_url=%2Fextensions%2Finstall");
  const billingHref = (plan: "pro" | "security_pro") =>
    getConfiguredAppUrlForPath("/sign-up", `redirect_url=${encodeURIComponent(`/billing?required=${plan}`)}`);

  return (
    <main className="min-h-screen bg-[#090a0a] px-5 py-12 text-zinc-100 md:px-8 lg:py-16">
      <section className="mx-auto flex w-full max-w-6xl flex-col gap-10">
        <header className="max-w-3xl">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-emerald-300">Pricing</p>
          <h1 className="mt-4 font-[family-name:var(--font-heading)] text-5xl font-semibold leading-tight text-zinc-50 sm:text-6xl">
            Find it free. Try AI fixes free for 7 days.
          </h1>
          <p className="mt-5 text-lg leading-8 text-zinc-300">
            Every plan starts with a free account. Scans run in your editor, and code and secret values stay on your machine.
            Pay when you want DryLake AI to write the fix, or when your team needs an audit trail.
          </p>
        </header>

        <section className="grid gap-5 lg:grid-cols-3">
          {plans.map((plan) => (
            <article
              key={plan.id}
              className={`relative flex flex-col rounded-xl border bg-[#111414] p-6 shadow-xl shadow-black/30 ${plan.accent} ${plan.id === "pro" ? "lg:-translate-y-2" : ""}`}
            >
              {plan.id === "pro" ? (
                <span className="absolute -top-3 right-5 rounded bg-emerald-400 px-2 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-950">
                  Most popular
                </span>
              ) : null}
              <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-zinc-400">{plan.name}</p>
              <div className="mt-3 flex items-end gap-2">
                <span className="text-5xl font-semibold text-zinc-50">{plan.price}</span>
                <span className="pb-2 font-mono text-[11px] uppercase tracking-[0.14em] text-zinc-500">{plan.per}</span>
              </div>
              <p className="mt-3 text-base font-semibold text-zinc-200">{plan.pitch}</p>
              <ul className="mt-5 flex-1 space-y-2 text-sm leading-6 text-zinc-300">
                {plan.items.map((item) => (
                  <li key={item} className="flex gap-2">
                    <span className="mt-1 text-emerald-300">✓</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <a
                className={`mt-6 inline-flex justify-center rounded border px-5 py-3 text-sm font-semibold transition ${
                  plan.id === "free"
                    ? "border-zinc-700 bg-zinc-950 text-zinc-100 hover:border-emerald-400"
                    : plan.id === "pro"
                      ? "border-emerald-400 bg-emerald-400 text-zinc-950 hover:bg-emerald-300"
                      : "border-fuchsia-400 bg-fuchsia-400 text-zinc-950 hover:bg-fuchsia-300"
                }`}
                href={plan.id === "free" ? joinHref : billingHref(plan.id === "pro" ? "pro" : "security_pro")}
              >
                {plan.cta}
              </a>
            </article>
          ))}
        </section>

        <section className="overflow-x-auto rounded-xl border border-zinc-800 bg-[#111414]">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-zinc-800 font-mono text-[11px] uppercase tracking-[0.14em] text-zinc-500">
              <tr>
                <th className="px-5 py-4">Feature</th>
                <th className="px-5 py-4 text-center">Free</th>
                <th className="px-5 py-4 text-center">Pro $10</th>
                <th className="px-5 py-4 text-center">Enterprise $40</th>
              </tr>
            </thead>
            <tbody>
              {matrix.map(([label, free, pro, ent]) => (
                <tr key={label} className="border-b border-zinc-900 last:border-0">
                  <td className="px-5 py-3 text-zinc-300">{label}</td>
                  <td className="px-5 py-3 text-center"><Cell value={free} /></td>
                  <td className="px-5 py-3 text-center"><Cell value={pro} /></td>
                  <td className="px-5 py-3 text-center"><Cell value={ent} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="grid gap-5 md:grid-cols-3">
          {[
            ["Why do I need an account for Free?", "So your plan, ignores, and approvals follow you between machines, and so we can keep DryLake free without ads or selling data. Scans still run locally."],
            ["What does DryLake AI see?", "Only the lines around one finding, with secrets replaced by <REDACTED>. You see the result as a diff and nothing is written until you click Apply."],
            ["Does the audit log record my code?", "No. It records who scanned, fixed, ignored, or approved what, with rule IDs, severities, and counts. Never code or secret values."],
          ].map(([q, a]) => (
            <article key={q} className="rounded-xl border border-zinc-800 bg-zinc-950 p-6">
              <h2 className="text-base font-semibold text-zinc-50">{q}</h2>
              <p className="mt-3 text-sm leading-7 text-zinc-400">{a}</p>
            </article>
          ))}
        </section>

        <div className="flex flex-wrap gap-3">
          <a className="inline-flex rounded border border-emerald-400 bg-emerald-400 px-5 py-3 text-sm font-semibold text-zinc-950 hover:bg-emerald-300" href={installHref}>
            Install the extension
          </a>
        </div>
      </section>
    </main>
  );
}

import type { Metadata } from "next";

import { getConfiguredAppUrlForPath } from "@/lib/site-hosts";

export const metadata: Metadata = {
  title: "Secrets and MCP",
  description:
    "DryLake scans MCP configs and secret-like names, seals values with AES-256-GCM, and rechecks on a timer.",
};

const localCoverage = [
  "MCP servers, commands, and config paths",
  "IDE extensions and publishers",
  "Skills, rules, prompts, and risky workspace artifacts",
  "Secrets, .env exposure, and private-key signals",
  "Blast radius and suspicious workspace surface changes",
];

const trustRules = [
  "Local Guard scan runs before paid cloud analysis is even relevant.",
  "Approved upload uses redacted findings and structured metadata only.",
  "Raw secrets, .env values, private keys, and full source files are not uploaded by default.",
  "Saved reports separate personal history from team-shared security state.",
  "Guard for Teams adds policy, baselines, and recurring watch checks rather than replacing local review.",
];

const productLayers = [
  {
    title: "Free local Guard",
    detail:
      "Run the extension locally, scan your workspace, inspect Guard findings, and keep the first security pass inside the editor.",
    includes: ["Local scan", "Local report review", "Extension connection", "No paid upload required"],
  },
  {
    title: "Paid DryLake",
    detail:
      "Approve redacted upload when you want Fix with AI, Deep Cloud Analysis, saved reports, and personal paid remediation workflows.",
    includes: ["Approved upload", "Fix with AI", "Deep Cloud Analysis", "Saved personal reports", "Local Watchdog"],
  },
  {
    title: "Guard for Teams",
    detail:
      "Share the security workflow across the organization with baselines, policy, recurring drift checks, and shared report history.",
    includes: ["Shared reports", "Team Baseline", "Team policy", "Continuous Watch", "Recurring drift history"],
  },
];

const teamSecurityOutcomes = [
  "Detect new MCP tools and extensions against the established baseline.",
  "Record baseline drift, suspicious artifacts, and policy violations in one place.",
  "Re-open saved reports on the website and compare them against team history.",
  "Treat Guard as an operational review surface, not just a one-time scan.",
];

function ActionLink({
  href,
  label,
  variant = "primary",
}: {
  href: string;
  label: string;
  variant?: "primary" | "secondary";
}) {
  const className =
    variant === "primary"
      ? "inline-flex rounded border border-emerald-400 bg-emerald-400 px-5 py-3 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-300"
      : "inline-flex rounded border border-zinc-700 bg-zinc-950 px-5 py-3 text-sm font-semibold text-zinc-100 transition hover:border-orange-400 hover:text-orange-200";

  return (
    <a className={className} href={href}>
      {label}
    </a>
  );
}

export default function GuardPage() {
  const signUpHref = getConfiguredAppUrlForPath("/sign-up", "redirect_url=%2Fbilling%3Fwelcome%3D1");
  const installHref = getConfiguredAppUrlForPath("/extensions/install");
  const pricingHref = getConfiguredAppUrlForPath("/pricing");

  return (
    <main className="min-h-screen bg-[#090a0a] px-5 py-12 text-zinc-100 md:px-8 lg:py-16">
      <section className="mx-auto flex w-full max-w-7xl flex-col gap-10">
        <section className="grid gap-8 rounded-lg border border-zinc-800 bg-[#111414] p-6 md:p-8 lg:grid-cols-[0.95fr_1.05fr] lg:p-10">
          <div className="space-y-6">
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-emerald-300">Secrets and MCP</p>
            <h1 className="max-w-4xl text-4xl font-semibold leading-tight text-zinc-50 sm:text-5xl lg:text-6xl">
              Scan the agent setup, then keep the secrets out of it.
            </h1>
            <p className="max-w-3xl text-lg leading-8 text-zinc-300">
              DryLake scans MCP configs and secret-like names, seals a value with AES-256-GCM, and asks your Claude or Codex to review the redacted result on a timer.
            </p>
            <div className="flex flex-wrap gap-3">
              <ActionLink href={pricingHref} label="View membership" />
              <ActionLink href={installHref} label="Install extension" variant="secondary" />
              <ActionLink href={signUpHref} label="Create account" variant="secondary" />
            </div>
          </div>

          <div className="grid gap-4">
            <div className="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950 shadow-2xl shadow-black/30">
              <div className="flex items-center justify-between gap-3 border-b border-zinc-800 px-4 py-3">
                <div>
                  <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-300">
                    Local scan
                  </p>
                  <p className="mt-1 text-sm text-zinc-400">
                    MCP servers and secret names inside the VS Code extension.
                  </p>
                </div>
                <span className="rounded border border-emerald-400/40 bg-emerald-400/10 px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-200">
                  Membership
                </span>
              </div>
              <video autoPlay muted loop playsInline poster="/marketplace/extension/media/guard-security.gif?v=20261130b" aria-label="DryLake scan of MCP servers and secret names" className="aspect-video w-full bg-[#080b0a] object-cover object-top">
                <source src="/marketplace/extension/media/guard-security.mp4?v=20261130b" type="video/mp4" />
              </video>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950">
                <div className="border-b border-zinc-800 px-4 py-3">
                  <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-orange-300">
                    Seal
                  </p>
                  <p className="mt-1 text-sm text-zinc-400">
                    The value leaves the file. The line becomes a placeholder.
                  </p>
                </div>
                <video autoPlay muted loop playsInline poster="/marketplace/extension/media/guard-paid-features.gif?v=20261130b" aria-label="DryLake seal flow for a workspace secret" className="aspect-video w-full bg-[#080b0a] object-cover object-top">
                  <source src="/marketplace/extension/media/guard-paid-features.mp4?v=20261130b" type="video/mp4" />
                </video>
              </div>

              <div className="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950">
                <div className="border-b border-zinc-800 px-4 py-3">
                  <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-300">
                    Scheduled audit
                  </p>
                  <p className="mt-1 text-sm text-zinc-400">
                    Your Claude or Codex reviews the redacted brief on the interval you set.
                  </p>
                </div>
                <video autoPlay muted loop playsInline poster="/marketplace/extension/media/agent-control.gif?v=20261130b" aria-label="DryLake scheduled security audit" className="aspect-video w-full bg-[#080b0a] object-cover object-top">
                  <source src="/marketplace/extension/media/agent-control.mp4?v=20261130b" type="video/mp4" />
                </video>
              </div>
            </div>

            <div className="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950">
              <div className="border-b border-zinc-800 px-4 py-3">
                <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-violet-300">
                  Agent ID
                </p>
                <p className="mt-1 text-sm text-zinc-400">
                  Name an owner for each MCP server. A high-risk server waits for approval. The $40 plan saves the record.
                </p>
              </div>
              <video autoPlay muted loop playsInline poster="/marketplace/extension/media/agent-id.gif?v=20261130b" aria-label="DryLake Agent ID owner and approval list" className="aspect-video w-full bg-[#080b0a] object-cover object-top">
                <source src="/marketplace/extension/media/agent-id.mp4?v=20261130b" type="video/mp4" />
              </video>
            </div>
          </div>
        </section>

        <section className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
          <article className="rounded-lg border border-zinc-800 bg-zinc-950 p-6">
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-orange-300">What Guard scans locally</p>
            <h2 className="mt-4 text-3xl font-semibold leading-tight text-zinc-50 sm:text-4xl">
              The first decision stays in the editor.
            </h2>
            <p className="mt-4 text-base leading-8 text-zinc-300">
              Guard is designed so the user can inspect agent risk before they choose any paid upload or team-level workflow.
            </p>
          </article>

          <article className="rounded-lg border border-zinc-800 bg-[#111414] p-6">
            <div className="grid gap-3 sm:grid-cols-2">
              {localCoverage.map((item) => (
                <div key={item} className="rounded border border-zinc-800 bg-zinc-950 px-4 py-3 text-sm leading-6 text-zinc-300">
                  {item}
                </div>
              ))}
            </div>
          </article>
        </section>

        <section className="grid gap-6 lg:grid-cols-3">
          {productLayers.map((layer) => (
            <article key={layer.title} className="rounded-lg border border-zinc-800 bg-[#111414] p-6">
              <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-emerald-300">{layer.title}</p>
              <p className="mt-4 text-sm leading-7 text-zinc-300">{layer.detail}</p>
              <div className="mt-5 grid gap-3">
                {layer.includes.map((item) => (
                  <div key={item} className="rounded border border-zinc-800 bg-zinc-950 px-4 py-3 text-sm text-zinc-300">
                    {item}
                  </div>
                ))}
              </div>
            </article>
          ))}
        </section>

        <section className="grid gap-6 lg:grid-cols-[1fr_1fr]" id="team-security">
          <article className="rounded-lg border border-zinc-800 bg-[#111414] p-6">
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-orange-300">Approval and trust boundary</p>
            <h2 className="mt-4 text-3xl font-semibold text-zinc-50">Paid upload is explicit and reviewable.</h2>
            <div className="mt-5 grid gap-3">
              {trustRules.map((rule) => (
                <div key={rule} className="rounded border border-zinc-800 bg-zinc-950 px-4 py-3 text-sm leading-6 text-zinc-300">
                  {rule}
                </div>
              ))}
            </div>
          </article>

          <article className="rounded-lg border border-zinc-800 bg-zinc-950 p-6">
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-emerald-300">What Guard for Teams adds</p>
            <h2 className="mt-4 text-3xl font-semibold text-zinc-50">Shared drift and policy review for the team.</h2>
            <div className="mt-5 grid gap-3">
              {teamSecurityOutcomes.map((item) => (
                <div key={item} className="rounded border border-zinc-800 bg-[#111414] px-4 py-3 text-sm leading-6 text-zinc-300">
                  {item}
                </div>
              ))}
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              <ActionLink href={pricingHref} label="Compare Free and Paid" />
              <a
                className="inline-flex rounded border border-zinc-700 bg-zinc-950 px-5 py-3 text-sm font-semibold text-zinc-100 transition hover:border-orange-400 hover:text-orange-200"
                href="mailto:support@xupracorp.com?subject=DryLake%20Guard%20for%20Teams"
              >
                Talk about Guard for Teams
              </a>
            </div>
          </article>
        </section>
      </section>
    </main>
  );
}

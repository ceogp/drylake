import type { Metadata } from "next";

import { getConfiguredAppUrlForPath } from "@/lib/site-hosts";

export const metadata: Metadata = {
  title: "Pricing",
  description:
    "DryLake is $10 per month for Fix with AI, or $40 per month for Agent ID. The scan, seal, and timer stay on your machine.",
};

const included = [
  "Fix with AI remediation plans from redacted findings",
  "Approved upload and Deep Cloud Analysis",
  "Saved security reports and Local Watchdog",
  "Bring your own Claude or Codex CLI for the scheduled audit",
  "Agent ID on the $40 plan: an owner and an approval record for each MCP server",
] as const;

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
      ? "inline-flex justify-center rounded border border-emerald-400 bg-emerald-400 px-5 py-3 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-300"
      : "inline-flex justify-center rounded border border-zinc-700 bg-zinc-950 px-5 py-3 text-sm font-semibold text-zinc-100 transition hover:border-orange-400 hover:text-orange-200";

  return (
    <a className={className} href={href}>
      {label}
    </a>
  );
}

export default function PricingPage() {
  const guardHref = getConfiguredAppUrlForPath("/guard");
  const installHref = getConfiguredAppUrlForPath("/extensions/install");
  const joinHref = getConfiguredAppUrlForPath("/sign-up", "redirect_url=%2Fonboarding%2Fplan");

  return (
    <main className="min-h-screen bg-[#090a0a] px-5 py-12 text-zinc-100 md:px-8 lg:py-16">
      <section className="mx-auto flex w-full max-w-6xl flex-col gap-8">
        <section className="rounded-xl border border-zinc-800 bg-[#111414] p-6 shadow-2xl shadow-black/30 md:p-10">
          <div className="max-w-4xl">
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-emerald-300">Membership</p>
            <h1 className="mt-4 font-[family-name:var(--font-heading)] text-5xl font-semibold leading-tight text-zinc-50 sm:text-6xl">
              Security membership for MCP and secrets.
            </h1>
            <p className="mt-5 text-lg leading-8 text-zinc-300">
              The scan, the seal, and the timer run on your machine. Membership is $10 a month. Agent ID is $40 a
              month and adds a named owner and an approval record for each MCP server.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <ActionLink href={joinHref} label="Start membership" />
              <ActionLink href={installHref} label="Install extension" variant="secondary" />
            </div>
          </div>
        </section>

        <section className="grid gap-6 lg:grid-cols-2">
          <article className="rounded-xl border border-emerald-400/60 bg-zinc-950 p-6 shadow-xl shadow-emerald-900/20 md:p-8">
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-emerald-300">Membership</p>
            <div className="mt-4 flex flex-wrap items-end gap-3">
              <h2 className="font-[family-name:var(--font-heading)] text-4xl font-semibold text-zinc-50">Fix with AI</h2>
              <div className="flex items-end gap-2">
                <span className="text-5xl font-semibold text-zinc-50">$10</span>
                <span className="pb-1 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
                  per month
                </span>
              </div>
            </div>
            <p className="mt-4 text-base font-semibold text-zinc-200">
              Hosted remediation and the cloud review you approve.
            </p>
            <p className="mt-3 text-sm leading-7 text-zinc-400">
              Hosted models run on Claude Sonnet 5.5. The local scan, seal, and timer stay included.
            </p>
            <div className="mt-6">
              <ActionLink href={joinHref} label="Start for $10" />
            </div>
          </article>
          <article className="rounded-xl border border-sky-400/60 bg-zinc-950 p-6 shadow-xl shadow-sky-900/20 md:p-8">
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-sky-300">Agent ID</p>
            <div className="mt-4 flex flex-wrap items-end gap-3">
              <h2 className="font-[family-name:var(--font-heading)] text-4xl font-semibold text-zinc-50">Named agents</h2>
              <div className="flex items-end gap-2">
                <span className="text-5xl font-semibold text-zinc-50">$40</span>
                <span className="pb-1 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
                  per month
                </span>
              </div>
            </div>
            <p className="mt-4 text-base font-semibold text-zinc-200">
              Everything in membership, plus an owner and an approval record for each MCP server.
            </p>
            <p className="mt-3 text-sm leading-7 text-zinc-400">
              DryLake names the agents it finds on this machine. A high-risk server waits until you approve it.
            </p>
            <div className="mt-6">
              <ActionLink href={joinHref} label="Start Agent ID for $40" />
            </div>
          </article>

          <article className="rounded-xl border border-zinc-800 bg-[#111414] p-6 md:p-8">
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-orange-300">Included</p>
            <h2 className="mt-4 font-[family-name:var(--font-heading)] text-3xl font-semibold text-zinc-50">
              What the membership covers
            </h2>
            <div className="mt-6 grid gap-3">
              {included.map((item) => (
                <div key={item} className="rounded border border-zinc-800 bg-[#090a0a] px-4 py-3 text-sm text-zinc-300">
                  {item}
                </div>
              ))}
            </div>
            <div className="mt-6">
              <ActionLink href={guardHref} label="See the Guard review" variant="secondary" />
            </div>
          </article>
        </section>
      </section>
    </main>
  );
}

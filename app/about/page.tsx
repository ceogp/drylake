import type { Metadata } from "next";

import { canonical } from "@/lib/seo";

import { getConfiguredAppUrlForPath } from "@/lib/site-hosts";

export const metadata: Metadata = {
  alternates: { canonical: canonical("/about") },
  title: "About",
  description: "Xupra builds security tools for AI-assisted software development. Our first product is DryLake.",
};

const beliefs = [
  {
    title: "Agents are a new attack surface",
    body: "Coding agents read your files, run commands, and call MCP servers on your behalf. A poisoned tool description or a rules file with hidden instructions can steer them as easily as a person typing. Security tooling has to look at those inputs, not just at the code.",
  },
  {
    title: "Security belongs in the editor",
    body: "Issues are cheapest to fix while you are still writing the code. DryLake runs where developers already work: VS Code, Cursor, and Windsurf. It re-checks files on save and fixes them with the AI the developer already uses.",
  },
  {
    title: "Your code stays yours",
    body: "Scans run locally. Secret values are never displayed or uploaded. When our AI writes a fix, it sees only the redacted lines around one finding, and nothing changes until you approve the diff.",
  },
  {
    title: "Free should be genuinely useful",
    body: "Finding problems is free with an account. People pay when they want DryLake AI to write the fix, or when a team needs an audit trail. They don't pay to find out whether they have a problem.",
  },
];

const stats = [
  ["3", "areas covered: code, MCP servers, AI agents"],
  ["8", "MCP clients understood out of the box"],
  ["60+", "security rules across 12 languages and formats"],
  ["0", "secret values ever uploaded"],
];

export default function AboutPage() {
  const installHref = getConfiguredAppUrlForPath("/extensions/install");

  return (
    <main className="bg-[#f6f7f3] text-zinc-950">
      <section className="border-b border-zinc-300 bg-[radial-gradient(circle_at_12%_18%,rgba(0,201,139,0.13),transparent_30%),linear-gradient(180deg,#f6f7f3_0%,#ffffff_100%)] px-5 py-20 md:px-8">
        <div className="mx-auto max-w-5xl">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700">About Xupra</p>
          <h1 className="mt-4 max-w-4xl text-5xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
            We make AI-assisted development safe to rely on.
          </h1>
          <p className="mt-6 max-w-3xl text-lg leading-8 text-zinc-700">
            Software is increasingly written with coding agents that read files, run commands, and connect to outside tools.
            That makes developers faster, and it opens new ways for things to go wrong. Xupra builds the security layer for
            this new workflow. Our first product is DryLake. It reviews your code, the MCP servers your agents connect to, and
            how those agents are configured, right inside the editor.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a className="xupra-button-primary rounded-md px-5 py-3 text-sm" href={installHref}>Try DryLake free</a>
            <a className="xupra-button-secondary rounded-md px-5 py-3 text-sm" href="/contact">Contact us</a>
          </div>
        </div>
      </section>

      <section className="px-5 py-16 md:px-8">
        <div className="mx-auto grid max-w-5xl gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {stats.map(([n, label]) => (
            <div key={label} className="rounded-2xl border border-zinc-300 bg-white p-6">
              <p className="text-4xl font-semibold tracking-tight text-zinc-950">{n}</p>
              <p className="mt-2 text-sm leading-6 text-zinc-600">{label}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="border-t border-zinc-300 bg-white px-5 py-16 md:px-8">
        <div className="mx-auto max-w-5xl">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-zinc-500">What we believe</p>
          <div className="mt-8 grid gap-6 md:grid-cols-2">
            {beliefs.map((b) => (
              <article key={b.title} className="rounded-2xl border border-zinc-200 bg-[#f6f7f3] p-7">
                <h2 className="text-xl font-semibold text-zinc-950">{b.title}</h2>
                <p className="mt-3 text-sm leading-7 text-zinc-600">{b.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="border-t border-zinc-300 px-5 py-16 md:px-8">
        <div className="mx-auto grid max-w-5xl gap-8 md:grid-cols-[1fr_1.2fr] md:items-center">
          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-zinc-500">Where we run</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight">Built on AWS, backed by 99VC and AWS Startups.</h2>
          </div>
          <p className="text-base leading-8 text-zinc-600">
            The DryLake service runs on AWS in Tokyo. Credentials and extension tokens are encrypted at rest, and paid AI fixes
            use Claude through Anthropic&apos;s API with redacted input only. Enterprise customers get an organization audit log of
            every scan, fix, and approval, which they can export for their own compliance review.
          </p>
        </div>
      </section>
    </main>
  );
}

import type { Metadata } from "next";

import { canonical } from "@/lib/seo";

import { SUPPORT_EMAIL } from "@/components/site-footer";

export const metadata: Metadata = {
  alternates: { canonical: canonical("/careers") },
  title: "Careers",
  description: "Work on security for AI-assisted software development at Xupra.",
};

const areas = [
  {
    title: "Security research",
    body: "Find the next class of attacks on coding agents and MCP servers, then turn them into detections that ship to every DryLake user.",
  },
  {
    title: "Editor & developer tooling",
    body: "Build the extension people live in every day: fast scans, precise diagnostics, and fixes that feel native in VS Code, Cursor, and Windsurf.",
  },
  {
    title: "Applied AI",
    body: "Make AI-written security fixes correct, minimal, and verifiable, with strict guarantees that secrets never leave the developer's machine.",
  },
  {
    title: "Developer relations",
    body: "Help teams adopt agent security: write, speak, record demos, and bring what developers need back into the product.",
  },
];

const howWeWork = [
  "Small team, high ownership: you ship to real users in your first weeks.",
  "Remote-friendly, writing-first, with deep work protected.",
  "We use the tools we build, and our own agents run under DryLake.",
  "Security and privacy are product features, not afterthoughts.",
];

export default function CareersPage() {
  const subject = encodeURIComponent("Careers at Xupra");
  return (
    <main className="bg-[#f6f7f3] text-zinc-950">
      <section className="border-b border-zinc-300 bg-[radial-gradient(circle_at_85%_10%,rgba(56,189,248,0.13),transparent_30%),linear-gradient(180deg,#f6f7f3_0%,#ffffff_100%)] px-5 py-20 md:px-8">
        <div className="mx-auto max-w-5xl">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-sky-700">Careers</p>
          <h1 className="mt-4 max-w-4xl text-5xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
            Help secure the way software gets written now.
          </h1>
          <p className="mt-6 max-w-3xl text-lg leading-8 text-zinc-700">
            AI agents now write and run a growing share of the world&apos;s code. We&apos;re building the security layer for that
            shift, starting with DryLake. We don&apos;t have open roles posted right now, but we always want to hear from people who
            care about this problem.
          </p>
          <a className="xupra-button-primary mt-8 inline-flex rounded-md px-5 py-3 text-sm" href={`mailto:${SUPPORT_EMAIL}?subject=${subject}`}>
            Introduce yourself
          </a>
        </div>
      </section>

      <section className="px-5 py-16 md:px-8">
        <div className="mx-auto max-w-5xl">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-zinc-500">Who we want to hear from</p>
          <div className="mt-8 grid gap-6 md:grid-cols-2">
            {areas.map((a) => (
              <article key={a.title} className="rounded-2xl border border-zinc-300 bg-white p-7">
                <h2 className="text-xl font-semibold">{a.title}</h2>
                <p className="mt-3 text-sm leading-7 text-zinc-600">{a.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="border-t border-zinc-300 bg-white px-5 py-16 md:px-8">
        <div className="mx-auto grid max-w-5xl gap-10 md:grid-cols-[1fr_1.2fr]">
          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-zinc-500">How we work</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight">Small team, real users, hard problems.</h2>
          </div>
          <ul className="space-y-4">
            {howWeWork.map((item) => (
              <li key={item} className="flex gap-3 text-base leading-7 text-zinc-700">
                <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                {item}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="border-t border-zinc-300 px-5 py-14 md:px-8">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4">
          <p className="max-w-2xl text-base leading-7 text-zinc-700">
            Send a short note about what you&apos;ve built and what you want to work on to{" "}
            <a className="font-semibold text-emerald-700 hover:text-emerald-600" href={`mailto:${SUPPORT_EMAIL}?subject=${subject}`}>{SUPPORT_EMAIL}</a>.
          </p>
        </div>
      </section>
    </main>
  );
}

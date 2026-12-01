import type { Metadata } from "next";

import { canonical } from "@/lib/seo";

import { SUPPORT_EMAIL } from "@/components/site-footer";

export const metadata: Metadata = {
  alternates: { canonical: canonical("/contact") },
  title: "Contact",
  description: "Contact Xupra about DryLake support, Enterprise plans, security reports, and partnerships.",
};

const topics = [
  { title: "Product support", body: "Help installing, signing in, scanning, or fixing with DryLake.", subject: "DryLake support" },
  { title: "Enterprise & teams", body: "Audit log, Agent ID, team rollout, invoicing, and security reviews.", subject: "DryLake Enterprise" },
  { title: "Report a vulnerability", body: "Found a security issue in DryLake or our service? Tell us privately and we'll respond quickly.", subject: "Security report" },
  { title: "Partnerships & press", body: "Integrations, investors, media, and speaking requests.", subject: "Partnership / press" },
];

export default function ContactPage() {
  return (
    <main className="bg-[#f6f7f3] text-zinc-950">
      <section className="border-b border-zinc-300 bg-[radial-gradient(circle_at_12%_18%,rgba(0,201,139,0.13),transparent_30%),linear-gradient(180deg,#f6f7f3_0%,#ffffff_100%)] px-5 py-20 md:px-8">
        <div className="mx-auto max-w-5xl">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700">Contact</p>
          <h1 className="mt-4 text-5xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">Talk to us.</h1>
          <p className="mt-6 max-w-2xl text-lg leading-8 text-zinc-700">
            One inbox reaches the team. We usually reply within one business day.
          </p>
          <div className="mt-8 inline-flex flex-wrap items-center gap-4 rounded-2xl border border-zinc-300 bg-white px-6 py-5 shadow-[0_18px_50px_rgba(15,23,42,0.08)]">
            <span className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-zinc-500">Email</span>
            <a className="text-2xl font-semibold text-zinc-950 hover:text-emerald-700" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
          </div>
        </div>
      </section>

      <section className="px-5 py-16 md:px-8">
        <div className="mx-auto grid max-w-5xl gap-6 md:grid-cols-2">
          {topics.map((t) => (
            <a
              key={t.title}
              className="group rounded-2xl border border-zinc-300 bg-white p-7 transition hover:-translate-y-0.5 hover:border-zinc-500"
              href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(t.subject)}`}
            >
              <h2 className="text-xl font-semibold">{t.title}</h2>
              <p className="mt-3 text-sm leading-7 text-zinc-600">{t.body}</p>
              <p className="mt-5 text-sm font-semibold text-emerald-700 group-hover:text-emerald-600">Email us →</p>
            </a>
          ))}
        </div>
      </section>
    </main>
  );
}

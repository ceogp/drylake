import type { Metadata } from "next";

import { canonical } from "@/lib/seo";

import { Scanner } from "./scanner";

export const metadata: Metadata = {
  alternates: { canonical: canonical("/scan") },
  title: { absolute: "Free MCP & Code Security Scanner Online | DryLake" },
  description:
    "Paste an mcp.json, Claude Code settings, CLAUDE.md or code and get a free security report in seconds: leaked API keys, tool poisoning, prompt injection, risky permissions, injection and more. No install.",
};

const checks = [
  ["MCP configs", "Unpinned packages, plaintext API keys, whole-disk access, auto-approved tools, remote servers without TLS or auth."],
  ["Agent settings", "Claude Code permission bypasses and risky hooks; prompt injection and hidden characters in CLAUDE.md, AGENTS.md, rules and skills."],
  ["Code", "Injection, hardcoded secrets, weak crypto, XSS, SSRF, path traversal, unsafe deserialization, GitHub Actions and IaC risks."],
];

export default function ScanPage() {
  const app = "https://drylake.xupracorp.com";
  return (
    <main className="min-h-screen bg-[#090a0a] px-5 py-12 text-zinc-100 md:px-8 lg:py-16">
      <section className="mx-auto flex w-full max-w-5xl flex-col gap-8">
        <header>
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-emerald-300">Free online scanner</p>
          <h1 className="mt-4 text-4xl font-semibold leading-tight text-zinc-50 sm:text-5xl">Is your MCP config safe?</h1>
          <p className="mt-5 max-w-3xl text-lg leading-8 text-zinc-300">
            Paste an MCP config, agent settings file or code and get a security report in seconds. No sign-up, no install.
          </p>
        </header>

        <Scanner installUrl={`${app}/extensions/install`} pricingUrl={`${app}/pricing`} />

        <section className="grid gap-4 md:grid-cols-3">
          {checks.map(([title, body]) => (
            <article key={title} className="rounded-xl border border-zinc-800 bg-zinc-950 p-5">
              <h2 className="text-base font-semibold text-zinc-50">{title}</h2>
              <p className="mt-2 text-sm leading-6 text-zinc-400">{body}</p>
            </article>
          ))}
        </section>

        <p className="text-sm leading-7 text-zinc-500">
          The same 70+ rules run inside the free DryLake extension for VS Code and Cursor, which scans your whole workspace, every MCP server
          your editors and agents use, and learns which findings matter to you. AI agents can call the same checks through the{" "}
          <a className="text-emerald-300 underline" href={`${app}/mcp`}>DryLake MCP server</a>.
        </p>
      </section>
    </main>
  );
}

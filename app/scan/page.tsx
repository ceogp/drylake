import type { Metadata } from "next";

import { canonical } from "@/lib/seo";
import { getCurrentAppContext } from "@/lib/services/current-user";

import { Scanner } from "./scanner";

export const metadata: Metadata = {
  alternates: { canonical: canonical("/scan") },
  title: { absolute: "Free Quantum-Safe Crypto Check: Find RSA and ECC in Your Code | DryLake" },
  description:
    "Free online check for quantum-vulnerable cryptography: paste code or a TLS config and DryLake finds RSA, ECDSA, ECDH, Ed25519 and Diffie-Hellman use, plus crypto broken today (short RSA keys, DES, RC4, AES-ECB, MD5, SHA-1, old TLS). Also checks app security, MCP configs and code.",
};

const checks = [
  ["Quantum-safe crypto", "RSA, ECDSA, ECDH, Ed25519, X25519 and Diffie-Hellman that a quantum computer breaks; RSA/ECDSA JWTs; plus short RSA keys, DES, RC4, AES-ECB, MD5, SHA-1 and TLS 1.0/1.1."],
  ["App security", "Supabase tables without Row Level Security, service-role keys in the browser, secrets in NEXT_PUBLIC_ variables, open Firebase rules, unverified Stripe webhooks."],
  ["MCP & agent configs", "Unpinned packages, plaintext API keys, whole-disk access, auto-approved tools; prompt injection and hidden characters in CLAUDE.md, AGENTS.md, rules and skills."],
  ["Code", "Injection, hardcoded secrets, weak crypto, XSS, SSRF, path traversal, unsafe deserialization, GitHub Actions and IaC risks."],
];

type Mode = "quantum" | "config" | "command" | "vibe" | "code";

export const dynamic = "force-dynamic";

export default async function ScanPage({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  const app = "https://drylake.xupracorp.com";
  const requested = (await searchParams).mode;
  const mode: Mode = requested === "command" || requested === "vibe" || requested === "code" || requested === "config" ? requested : "quantum";
  const context = await getCurrentAppContext().catch(() => null);
  const back = encodeURIComponent(`/scan${mode === "quantum" ? "" : `?mode=${mode}`}`);
  return (
    <main className="min-h-screen bg-[#090a0a] px-5 py-12 text-zinc-100 md:px-8 lg:py-16">
      <section className="mx-auto flex w-full max-w-5xl flex-col gap-8">
        <header>
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-emerald-300">Free with a DryLake account</p>
          <h1 className="mt-4 text-4xl font-semibold leading-tight text-zinc-50 sm:text-5xl">Is your code ready for quantum computers?</h1>
          <p className="mt-5 max-w-3xl text-lg leading-8 text-zinc-300">
            Paste code or a TLS config and see every RSA, elliptic-curve and Diffie-Hellman use a quantum computer will break, plus crypto
            that is broken already. You can also check an app, an MCP config, code, or an agent command. Results in seconds, no install.{" "}
            {context ? "" : "Create a free account to start; it takes a minute."}
          </p>
        </header>

        <Scanner
          installUrl={`${app}/extensions/install`}
          pricingUrl={`${app}/pricing`}
          initialMode={mode}
          signedIn={Boolean(context)}
          signUpUrl={`/sign-up?redirect_url=${back}`}
          signInUrl={`/sign-in?redirect_url=${back}`}
        />

        <section className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {checks.map(([title, body]) => (
            <article key={title} className="rounded-xl border border-zinc-800 bg-zinc-950 p-5">
              <h2 className="text-base font-semibold text-zinc-50">{title}</h2>
              <p className="mt-2 text-sm leading-6 text-zinc-400">{body}</p>
            </article>
          ))}
        </section>

        <p className="text-sm leading-7 text-zinc-500">
          The free DryLake extension for VS Code and Cursor runs these checks on your whole project, with an inventory of every algorithm it
          finds. Agents can call the same checks through the{" "}
          <a className="text-emerald-300 underline" href={`${app}/mcp`}>DryLake MCP server</a>.
        </p>
      </section>
    </main>
  );
}

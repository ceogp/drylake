import Link from "next/link";
import Image from "next/image";
import { headers } from "next/headers";
import type { Metadata } from "next";
import type { ReactNode } from "react";

import { DryLakeLogo } from "@/components/drylake-logo";
import {
  getConfiguredAppUrlForPath,
  isConfiguredMarketingHost,
  normalizeHost,
} from "@/lib/site-hosts";

const pillars = [
  {
    eyebrow: "Agentic Firewall",
    title: "Your agent asks DryLake before it acts",
    body: "One click installs DryLake as a hook in Claude Code and Codex. Every command, file edit and web fetch is checked first, in about 50 ms on your machine. rm -rf ~, sending your SSH or cloud keys anywhere, reverse shells and agents switching off their own permissions are blocked. Force-pushes, publishing, terraform destroy and DROP TABLE wait for your OK. Prompt injection hidden in web pages, files and MCP results is flagged, and the agent is told not to follow it.",
    image: "/drylake/screens/firewall-card.png",
    height: 525,
    width: 645,
    tone: "border-rose-200 bg-rose-50 text-rose-800",
  },
  {
    eyebrow: "Security Vibe Check",
    title: "Is your AI-built app safe to ship?",
    body: "Built it with Claude, Codex, Cursor, Lovable or Bolt? The Vibe Check finds the mistakes behind most breaches of AI-built apps: Supabase tables without Row Level Security, the service-role key in frontend code, secrets in NEXT_PUBLIC_ and VITE_ variables, .env files headed for GitHub, open Firebase rules, Stripe webhooks anyone can fake, and API routes with no login check. You get a score, a verdict and a fix for each one.",
    image: "/drylake/screens/vibe-card.png",
    height: 525,
    width: 645,
    tone: "border-orange-200 bg-orange-50 text-orange-800",
  },
  {
    eyebrow: "Code Review",
    title: "Security bugs, found as you save",
    body: "60+ rules for injection, hardcoded keys, weak crypto, XSS, SSRF, path traversal, unsafe deserialization, GitHub Actions and IaC. Review the workspace, just your changes, or the current file.",
    image: "/drylake/screens/code-review-card.png",
    height: 820,
    width: 1400,
    tone: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  {
    eyebrow: "MCP Security",
    title: "Every MCP server your agents load",
    body: "VS Code, Cursor, Claude Code, Claude Desktop, Windsurf, Codex, Gemini CLI and Cline. Unpinned packages, plaintext keys, no-auth remotes, whole-disk access and auto-approved tools, plus live tool inspection and pinning that catches rug pulls.",
    image: "/drylake/screens/mcp-security-card.png",
    height: 900,
    width: 1400,
    tone: "border-sky-200 bg-sky-50 text-sky-800",
  },
  {
    eyebrow: "Agent Security",
    title: "What your agent is allowed to do",
    body: "Claude Code with checks off, Codex with no sandbox, Copilot auto-approve, hooks that send data out, and hidden instructions in CLAUDE.md, AGENTS.md, Cursor rules and skills. It also shows the secrets in reach, which you can seal into a local vault.",
    image: "/drylake/screens/agent-security-card.png",
    height: 900,
    width: 1400,
    tone: "border-violet-200 bg-violet-50 text-violet-800",
  },
  {
    eyebrow: "Learns from you · Always-on agent",
    title: "It gets better every time you use it",
    body: "Every fix, ignore and review teaches DryLake what matters in your code. Noise you keep dismissing is hidden (with undo), what you fix ranks first, and bugs that come back are flagged. Turn on the always-on agent and your local model (Hermes 3 via Ollama, LM Studio, llama.cpp) reviews each new finding and drafts fixes, continuously and without code leaving your machine. DryLake also plugs into Hermes Agent, Claude Code and Cursor over MCP.",
    image: "/drylake/screens/agent-learning-card.png",
    height: 520,
    width: 1400,
    tone: "border-amber-200 bg-amber-50 text-amber-800",
  },
] as const;

const fixModes = [
  {
    title: "Fix with my AI",
    price: "Free",
    body: "DryLake writes a precise fix prompt, with secrets redacted, and hands it to Claude Code, Cursor, or Copilot.",
    accent: "from-emerald-500/25 to-emerald-500/5 border-emerald-400/30",
  },
  {
    title: "Fix with DryLake AI",
    price: "Pro · $10/mo",
    body: "DryLake AI writes the patch and shows you the diff. Nothing changes until you click Apply.",
    accent: "from-sky-500/25 to-sky-500/5 border-sky-400/30",
  },
  {
    title: "Prove it to your team",
    price: "Enterprise · $40/mo",
    body: "An organization audit log of every firewall block, hijack attempt, scan, fix, MCP approval and sealed secret, with CSV/JSON export and Agent ID owners for every MCP server.",
    accent: "from-violet-500/25 to-violet-500/5 border-violet-400/30",
  },
] as const;

function HeroChip({ children }: { children: string }) {
  return (
    <span className="rounded-full border border-zinc-300 bg-white/90 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-700">
      {children}
    </span>
  );
}

function ActionLink({ children, href, variant = "primary" }: { children: ReactNode; href: string; variant?: "primary" | "secondary" }) {
  const className =
    variant === "primary"
      ? "xupra-button-primary rounded-md px-5 py-3 text-sm transition hover:-translate-y-0.5"
      : "xupra-button-secondary rounded-md px-5 py-3 text-sm transition hover:-translate-y-0.5";
  if (href.startsWith("/")) {
    return <Link className={className} href={href}>{children}</Link>;
  }
  return <a className={className} href={href} rel="noreferrer" target="_blank">{children}</a>;
}

function HomeExperience({ marketing }: { marketing: boolean }) {
  const appHref = (pathname: string, search = "") => (marketing ? getConfiguredAppUrlForPath(pathname, search) : pathname);
  const pricingHref = appHref("/pricing");
  const installHref = appHref("/extensions/install");
  const signUpHref = appHref("/sign-up", "redirect_url=%2Fextensions%2Finstall");

  return (
    <main className="min-h-screen bg-[#f6f7f3] text-zinc-950">
      <section className="relative overflow-hidden border-b border-zinc-300">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_12%_18%,rgba(0,201,139,0.15),transparent_28%),radial-gradient(circle_at_86%_10%,rgba(56,189,248,0.13),transparent_26%),linear-gradient(180deg,#f6f7f3_0%,#ffffff_52%,#f6f7f3_100%)]" />
        <div className="absolute inset-0 opacity-[0.72] [background-image:linear-gradient(rgba(15,23,42,0.06)_1px,transparent_1px),linear-gradient(90deg,rgba(15,23,42,0.06)_1px,transparent_1px)] [background-size:28px_28px]" />

        <div className="relative mx-auto grid max-w-7xl gap-12 px-5 py-16 sm:px-8 lg:grid-cols-[0.8fr_1.2fr] lg:items-center lg:px-10 lg:py-20">
          <section className="max-w-3xl">
            <DryLakeLogo className="mb-8 h-20 w-auto sm:h-24" priority tone="dark" />
            <div className="mb-6 flex flex-wrap gap-2">
              <HeroChip>Agentic firewall</HeroChip>
              <HeroChip>Security vibe check</HeroChip>
              <HeroChip>Claude Code · Codex</HeroChip>
            </div>
            <h1 className="max-w-4xl text-5xl font-semibold leading-[1.02] text-zinc-950 sm:text-6xl">
              A firewall for your AI coding agent.
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-8 text-zinc-700 sm:text-lg">
              Claude Code and Codex can run any command, read your keys and follow instructions hidden in a web page. DryLake
              checks every action before it runs, and vibe checks the app your agent built before you ship it. Free in VS Code
              and Cursor. Pro lets DryLake AI write the fixes for $10 a month.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <ActionLink href={installHref}>Install free</ActionLink>
              <ActionLink href={appHref("/scan", "mode=command")} variant="secondary">Try it in your browser</ActionLink>
              <ActionLink href={signUpHref} variant="secondary">Create account</ActionLink>
              <ActionLink href={pricingHref} variant="secondary">Pricing</ActionLink>
            </div>
          </section>

          <div className="overflow-hidden rounded-2xl border border-zinc-300 bg-[#0b1012] shadow-[0_30px_80px_rgba(15,23,42,0.25)]">
            <video
              aria-label="DryLake product demo: the Agentic Firewall stops a prompt-injection attack, then a full walkthrough in VS Code"
              className="h-auto w-full"
              controls
              playsInline
              poster="/drylake/drylake-firewall-poster.jpg"
              preload="metadata"
            >
              <source src="/drylake/drylake-product-demo.mp4" type="video/mp4" />
            </video>
            <p className="border-t border-zinc-800 px-4 py-3 text-xs text-zinc-400">
              Product demo with narration (3:51): the Agentic Firewall and Vibe Check, then a live walkthrough in VS Code.{" "}
              <a className="text-emerald-300 underline" href="/drylake/drylake-firewall.mp4">1-minute version</a>
            </p>
          </div>
        </div>
      </section>

      <section className="border-b border-zinc-300 bg-white px-5 py-16 sm:px-8 lg:px-10">
        <div className="mx-auto flex max-w-7xl flex-col gap-16">
          {pillars.map((p, i) => (
            <article key={p.eyebrow} className={`grid items-center gap-8 lg:grid-cols-[2fr_3fr] ${i % 2 ? "lg:[&>*:first-child]:order-2" : ""}`}>
              <div>
                <span className={`inline-flex rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] ${p.tone}`}>{p.eyebrow}</span>
                <h2 className="mt-4 text-3xl font-semibold tracking-tight text-zinc-950">{p.title}</h2>
                <p className="mt-4 text-base leading-8 text-zinc-600">{p.body}</p>
              </div>
              <div className="overflow-hidden rounded-2xl border border-zinc-300 shadow-[0_18px_50px_rgba(15,23,42,0.12)]">
                <Image alt={`DryLake ${p.eyebrow}`} className="h-auto w-full" height={p.height} src={p.image} width={p.width} />
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="bg-[#f6f7f3] px-5 py-16 sm:px-8 lg:px-10">
        <div className="mx-auto max-w-7xl">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-zinc-500">Fixing</p>
          <h2 className="mt-3 max-w-3xl text-3xl font-semibold tracking-tight text-zinc-950 sm:text-4xl">
            Find it free. Fix it with your AI, or ours.
          </h2>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {fixModes.map((m) => (
              <article key={m.title} className={`rounded-2xl border bg-gradient-to-br ${m.accent} p-6`}>
                <p className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-zinc-600">{m.price}</p>
                <h3 className="mt-2 text-xl font-semibold text-zinc-950">{m.title}</h3>
                <p className="mt-3 text-sm leading-7 text-zinc-600">{m.body}</p>
              </article>
            ))}
          </div>
          <p className="mt-8 max-w-3xl text-sm leading-7 text-zinc-600">
            Scans run in your editor. Secret values are never shown or uploaded, and AI fixes send only the redacted lines
            around one finding.
          </p>
        </div>
      </section>
    </main>
  );
}

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: { absolute: "DryLake: Agentic Firewall & Security Vibe Check for Claude Code and Codex | Xupra" },
    alternates: { canonical: "https://xupracorp.com/" },
    description:
      "An agentic firewall for Claude Code and Codex: blocks dangerous commands, secret leaks and prompt-injection hijacks before your AI agent runs them. Plus a Security Vibe Check for AI-built apps (Supabase RLS, exposed keys, Firebase rules). Free in VS Code and Cursor.",
  };
}

export default async function Home() {
  const requestHeaders = await headers();
  const requestHost = normalizeHost(requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host"));
  return <HomeExperience marketing={isConfiguredMarketingHost(requestHost)} />;
}

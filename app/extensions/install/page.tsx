import type { Metadata } from "next";

import { canonical } from "@/lib/seo";
import Image from "next/image";
import Link from "next/link";

export const metadata: Metadata = {
  alternates: { canonical: canonical("/extensions/install") },
  title: "Install DryLake",
  description:
    "Install DryLake for VS Code or Cursor: find quantum-vulnerable crypto (RSA, ECC, Diffie-Hellman), plus security code review, MCP server security, and AI agent security in one extension.",
};

const MARKETPLACE_URL = "https://marketplace.visualstudio.com/items?itemName=xupracorp.drylake";
const OPEN_VSX_URL = "https://open-vsx.org/extension/xupracorp/drylake";

const steps = [
  { title: "Install", body: "From the VS Code Marketplace, or Open VSX for Cursor and Windsurf. Search “DryLake”." },
  { title: "Create your free account", body: "Click the DryLake shield in the activity bar, then Create free account. Approve the editor in your browser." },
  { title: "Run the Quantum-Safe Check", body: "One click lists every RSA, elliptic-curve and Diffie-Hellman use in your project, plus crypto that is broken already. Scan everything adds code review, MCP servers and agent settings." },
  { title: "Fix", body: "Free: Fix with my AI sends a redacted prompt to Claude Code, Cursor, or Copilot. Pro: DryLake AI writes the patch and shows a diff." },
];

const tabs = [
  {
    id: "quantum",
    eyebrow: "Quantum-Safe Crypto Check",
    title: "Find RSA and ECC before quantum does",
    body: "Lists every place your code uses RSA, ECDSA, ECDH, Ed25519, X25519 or Diffie-Hellman, which a large quantum computer breaks, across 14 languages plus TLS configs and key files. It also flags crypto that is broken already (RSA keys under 2048 bits, private keys in the repo, DES, RC4, AES-ECB, MD5, SHA-1, TLS 1.0/1.1) and recognizes post-quantum algorithms you already use.",
    image: "/drylake/screens/quantum-card.png",
    height: 764,
    width: 1272,
  },
  {
    id: "code",
    eyebrow: "Code Review",
    title: "Security review on every save",
    body: "60+ rules for injection, hardcoded keys, weak crypto, XSS, SSRF, path traversal, unsafe deserialization, GitHub Actions script injection, and container and IaC misconfiguration. It runs on the whole workspace, on just your changes, or on the current file.",
    image: "/drylake/screens/code-review-card.png",
    height: 820,
  },
  {
    id: "mcp",
    eyebrow: "MCP Security",
    title: "Every MCP server your agents load",
    body: "Reads VS Code, Cursor, Claude Code, Claude Desktop, Windsurf, Codex, Gemini CLI and Cline configs. It flags unpinned packages, keys in plain text, remote servers with no sign-in, whole-disk file access and auto-approved tools. It inspects live tool lists, then pins them so a tool that changes after you approved it is caught.",
    image: "/drylake/screens/mcp-security-card.png",
    height: 900,
  },
  {
    id: "agent",
    eyebrow: "Agent Security",
    title: "What your agent is allowed to do",
    body: "Catches Claude Code with permission checks off, Codex with no sandbox or set to never ask, Copilot auto-approve, hooks that send data out, and prompt injection or invisible Unicode in CLAUDE.md, AGENTS.md, Cursor rules and skills. It also shows the secrets in reach, which you can seal into a local encrypted vault.",
    image: "/drylake/screens/agent-security-card.png",
    height: 900,
  },
];

export default function ExtensionInstallPage() {
  return (
    <main className="min-h-screen bg-[#090a0a] text-zinc-100">
      <section className="mx-auto flex w-full max-w-6xl flex-col gap-12 px-5 py-12 md:px-8 lg:py-16">
        <header className="space-y-5">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-emerald-300">VS Code · Cursor · Windsurf</p>
          <h1 className="max-w-4xl text-4xl font-semibold leading-tight text-zinc-50 sm:text-5xl">
            Find quantum-vulnerable crypto in your editor.
          </h1>
          <p className="max-w-3xl text-lg leading-8 text-zinc-300">
            DryLake finds every RSA, elliptic-curve and Diffie-Hellman use a quantum computer will break, plus security bugs, leaked
            secrets, poisoned MCP tools and unsafe agent settings. It is free with an account. Pro adds DryLake AI fixes for $10 a month.
          </p>
          <div className="flex flex-wrap gap-3">
            <a
              className="inline-flex rounded border border-emerald-400 bg-emerald-400 px-5 py-3 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-300"
              href={MARKETPLACE_URL}
              rel="noopener noreferrer"
              target="_blank"
            >
              Install for VS Code
            </a>
            <a
              className="inline-flex rounded border border-zinc-700 bg-zinc-950 px-5 py-3 text-sm font-semibold text-zinc-100 transition hover:border-emerald-400"
              href={OPEN_VSX_URL}
              rel="noopener noreferrer"
              target="_blank"
            >
              Install for Cursor / Windsurf (Open VSX)
            </a>
            <Link className="inline-flex rounded border border-zinc-700 bg-zinc-950 px-5 py-3 text-sm font-semibold text-zinc-100 transition hover:border-emerald-400" href="/pricing">
              Pricing
            </Link>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <code className="block overflow-x-auto rounded border border-zinc-800 bg-black px-4 py-3 font-mono text-xs text-zinc-300">code --install-extension xupracorp.drylake</code>
            <code className="block overflow-x-auto rounded border border-zinc-800 bg-black px-4 py-3 font-mono text-xs text-zinc-300">cursor --install-extension xupracorp.drylake</code>
          </div>
        </header>

        <div className="overflow-hidden rounded-xl border border-zinc-800 bg-black shadow-2xl shadow-emerald-900/20">
          <video aria-label="DryLake demo with narration" className="h-auto w-full" controls playsInline poster="/drylake/drylake-demo-poster.jpg" preload="metadata">
            <source src="/drylake/drylake-demo.mp4" type="video/mp4" />
          </video>
        </div>

        <ol className="grid gap-4 md:grid-cols-4">
          {steps.map((step, index) => (
            <li key={step.title} className="rounded-lg border border-zinc-800 bg-[#111414] p-5">
              <p className="font-mono text-xs uppercase tracking-[0.16em] text-emerald-300">Step {index + 1}</p>
              <p className="mt-2 text-base font-semibold text-zinc-50">{step.title}</p>
              <p className="mt-2 text-sm leading-6 text-zinc-400">{step.body}</p>
            </li>
          ))}
        </ol>

        {tabs.map((tab, i) => (
          <article key={tab.id} className={`grid items-center gap-8 lg:grid-cols-[2fr_3fr] ${i % 2 ? "lg:[&>*:first-child]:order-2" : ""}`}>
            <div>
              <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-orange-300">{tab.eyebrow}</p>
              <h2 className="mt-3 text-3xl font-semibold text-zinc-50">{tab.title}</h2>
              <p className="mt-4 text-base leading-7 text-zinc-400">{tab.body}</p>
            </div>
            <div className="overflow-hidden rounded-xl border border-zinc-800 shadow-2xl shadow-emerald-900/20">
              <Image alt={`DryLake ${tab.eyebrow} tab`} className="h-auto w-full" height={tab.height} src={tab.image} width={"width" in tab ? tab.width : 1400} />
            </div>
          </article>
        ))}

        <section className="grid gap-5 rounded-xl border border-zinc-800 bg-[#111414] p-7 md:grid-cols-3">
          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-emerald-300">Privacy</p>
            <h2 className="mt-3 text-2xl font-semibold text-zinc-50">Your code stays on your machine.</h2>
          </div>
          <p className="text-sm leading-7 text-zinc-400 md:col-span-2">
            Scans run inside your editor. Secret values are never shown, logged, or uploaded. A DryLake AI fix (Pro) sends the
            lines around one finding with secrets replaced by &lt;REDACTED&gt;, and nothing is written until you approve the diff.
            The Enterprise audit log records who did what and to which rule. It never records code. The service runs on AWS in
            Tokyo, and tokens are encrypted at rest.
          </p>
        </section>

        <p className="text-sm text-zinc-500">
          Signing in from the editor opens the{" "}
          <Link className="text-orange-300 underline underline-offset-4 hover:text-orange-200" href="/extensions/connect">
            extension connect page
          </Link>
          .
        </p>
      </section>
    </main>
  );
}

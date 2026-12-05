import type { Metadata } from "next";
import Link from "next/link";

import { canonical } from "@/lib/seo";

export const metadata: Metadata = {
  alternates: { canonical: canonical("/mcp") },
  title: "DryLake MCP Server: quantum-safe crypto checks and security reviews for AI agents",
  description:
    "Hosted MCP server that lets Cursor, Claude Code, Hermes Agent and any MCP client find quantum-vulnerable cryptography (RSA, ECC, Diffie-Hellman), check commands before running them, check an app before launch, and scan code and MCP configs, with fixes by DryLake AI.",
};

const ENDPOINT = "https://drylake.xupracorp.com/api/mcp";

const tools = [
  { name: "drylake_quantum_check", plan: "Free", what: "Finds RSA, ECDSA, ECDH, Ed25519 and Diffie-Hellman that a quantum computer breaks, plus short RSA keys, DES, RC4, AES-ECB, MD5, SHA-1 and old TLS. Returns an algorithm inventory." },
  { name: "drylake_check_code", plan: "Free", what: "Checks code for injection, hardcoded keys, weak crypto, XSS, SSRF, path traversal, CI/CD and IaC risks, before your agent writes it." },
  { name: "drylake_check_agent_config", plan: "Free", what: "Audits mcp.json / claude_desktop_config.json / Codex config.toml, Claude Code settings, and CLAUDE.md / AGENTS.md / rules / skills for prompt injection." },
  { name: "drylake_check_command", plan: "Free", what: "Agentic firewall for any agent: check a shell command, file write or URL before acting. Returns allow / ask / deny with the reason." },
  { name: "drylake_app_security_check", plan: "Free", what: "App Security Check before launch: Supabase RLS, service-role keys in the browser, public env secrets, Firebase rules, Stripe webhooks, unauthenticated API routes." },
  { name: "drylake_fix_code", plan: "Pro", what: "DryLake AI returns a fixed version of the code with an explanation. Secrets are redacted before the model sees anything." },
  { name: "drylake_account", plan: "Free", what: "Shows the account, plan and available tools for the key." },
  { name: "drylake_audit_log", plan: "Enterprise", what: "Organization-wide security events: scans, fixes, MCP approvals, sealed secrets." },
];

export default function McpPage() {
  return (
    <main className="min-h-screen bg-[#090a0a] px-5 py-12 text-zinc-100 md:px-8 lg:py-16">
      <section className="mx-auto flex w-full max-w-5xl flex-col gap-10">
        <header>
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-emerald-300">MCP server</p>
          <h1 className="mt-4 text-4xl font-semibold leading-tight text-zinc-50 sm:text-5xl">Give your AI agent a security reviewer.</h1>
          <p className="mt-5 max-w-3xl text-lg leading-8 text-zinc-300">
            The hosted DryLake MCP server lets Cursor, Claude Code, Hermes Agent and any MCP client find quantum-vulnerable crypto, check a
            command before running it, check the app they built, scan code and configs, and fix what they find. Free with a DryLake account; AI fixes on Pro
            (7-day free trial).
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link className="rounded-md bg-emerald-400 px-5 py-3 text-sm font-semibold text-zinc-950 hover:bg-emerald-300" href="/app/api-keys">Get an API key</Link>
            <Link className="rounded-md border border-zinc-700 px-5 py-3 text-sm font-semibold text-zinc-100 hover:border-emerald-400" href="/pricing">Pricing</Link>
          </div>
          <code className="mt-6 block overflow-x-auto rounded border border-zinc-800 bg-black px-4 py-3 font-mono text-sm text-zinc-300">{ENDPOINT}</code>
        </header>

        <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-[#111414]">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-zinc-800 font-mono text-[11px] uppercase tracking-[0.14em] text-zinc-500">
              <tr><th className="px-5 py-3">Tool</th><th className="px-5 py-3">Plan</th><th className="px-5 py-3">What it does</th></tr>
            </thead>
            <tbody>
              {tools.map((t) => (
                <tr key={t.name} className="border-b border-zinc-900 last:border-0">
                  <td className="px-5 py-3 font-mono text-xs text-emerald-200">{t.name}</td>
                  <td className="px-5 py-3 text-zinc-300">{t.plan}</td>
                  <td className="px-5 py-3 text-zinc-400">{t.what}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <section className="grid gap-5 md:grid-cols-3">
          {[
            ["Hermes Agent", `# ~/.hermes/config.yaml\nmcp_servers:\n  drylake:\n    url: "${ENDPOINT}"\n    headers:\n      Authorization: "Bearer YOUR_KEY"`],
            ["Claude Code", `claude mcp add --transport http drylake \\\n  ${ENDPOINT} \\\n  --header "Authorization: Bearer YOUR_KEY"`],
            ["Cursor", `// ~/.cursor/mcp.json\n{ "mcpServers": { "drylake": {\n  "url": "${ENDPOINT}",\n  "headers": { "Authorization": "Bearer YOUR_KEY" }\n} } }`],
          ].map(([title, code]) => (
            <article key={title} className="rounded-xl border border-zinc-800 bg-zinc-950 p-5">
              <h2 className="text-base font-semibold text-zinc-50">{title}</h2>
              <pre className="mt-3 overflow-x-auto rounded bg-black p-3 font-mono text-[11px] leading-5 text-zinc-300">{code}</pre>
            </article>
          ))}
        </section>

        <p className="text-sm leading-7 text-zinc-500">
          Prefer to stay fully local? The DryLake VS Code extension also ships a local MCP server (stdio) that scans your workspace on your machine,
          and connects to Hermes, Cursor and Claude Code with one command.
        </p>
        <p className="text-sm text-zinc-500">
          Listed in the{" "}
          <a className="text-emerald-300 underline" href="https://registry.modelcontextprotocol.io/v0.1/servers?search=com.xupracorp/drylake">official MCP Registry</a>{" "}
          (com.xupracorp/drylake) and on{" "}
          <a className="text-emerald-300 underline" href="https://glama.ai/mcp/connectors/com.xupracorp/drylake">Glama</a>.
        </p>
      </section>
    </main>
  );
}

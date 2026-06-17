import Link from "next/link";

import { getSampleCertificateApiUrl, getSampleCertificatePublicUrl } from "@/KYAregistry/services/sample-certificate";

const offerItems = [
  {
    title: "Hosted KYA certificate",
    body: "A signed public record for one operator and one reviewed agent, MCP server, endpoint, package, repository, or agent card.",
  },
  {
    title: "Operator and asset binding",
    body: "Xupra records who operates the asset, what endpoint or manifest belongs to it, which public key is certified, and which wallet can be associated with it.",
  },
  {
    title: "MCP trust handshake",
    body: "A live verification path lets a verifier prepare a nonce challenge and confirm that the remote system still controls the certified operational key.",
  },
  {
    title: "Blockchain proof",
    body: "The public chain receives hashes and timestamps, not private customer evidence. It is the tamper-evidence layer for certificates and later ledger roots.",
  },
  {
    title: "KYA registry listing",
    body: "Approved assets can be published to the Xupra KYA Registry with certificate, API, endpoint, and metadata links for counterparties.",
  },
  {
    title: "Commercial event records",
    body: "When a seller wants it, Xupra can record hashed commercial references as internal KYA evidence without storing private payment data.",
  },
] as const;

const verificationFlow = [
  {
    label: "01",
    title: "Discover the MCP or agent surface",
    body: "Xupra starts from a public MCP registry entry, remote endpoint, agent card, package, repository, or company website.",
  },
  {
    label: "02",
    title: "Probe the endpoint",
    body: "Xupra can connect from our side to the company's MCP endpoint to record reachability, response headers, latency, and available public tool metadata where allowed.",
  },
  {
    label: "03",
    title: "Review and issue",
    body: "After agreement and payment, Xupra runs the review, records evidence privately, signs the hosted certificate, and publishes the public verification record.",
  },
  {
    label: "04",
    title: "Verify before transaction",
    body: "A buyer agent fetches the certificate, checks policy, validates status and signature, then uses MCP challenge-response for stronger live proof.",
  },
] as const;

const trustStack = [
  ["AWS KMS", "Signs the canonical certificate payload with a controlled Xupra issuer key."],
  ["AWS archive", "Stores signed certificate artifacts and publication manifests outside the public UI."],
  ["Public API", "Serves active status, certificate JSON, issuer metadata, badge, and MCP handshake tools."],
  ["Polygon anchor", "Records hashes for public tamper evidence once the certificate is anchored."],
] as const;

const agentMcpDifferences = [
  {
    title: "MCP server",
    body: "The server or endpoint exposes tools, resources, prompts, and context. It is what another application or agent connects to.",
  },
  {
    title: "Agent",
    body: "The actor deciding what to do. It may call an MCP server, delegate work, request data, trigger payment, or verify another agent before using it.",
  },
  {
    title: "KYA",
    body: "The trust layer between them. KYA binds the operator, MCP endpoint, agent identity, public key, wallet reference, policy, and certificate status.",
  },
] as const;

const certificateFields = [
  ["Issuer", "did:web:xupracorp.com"],
  ["Subject", "Example AI Inc."],
  ["Asset", "Payment MCP endpoint"],
  ["Endpoint", "https://example.ai/mcp"],
  ["Operational key", "agent-ed25519"],
  ["Wallet binding", "verified wallet reference"],
  ["KYA level", "KYA-L2"],
  ["Risk class", "MCP-R1"],
  ["Status", "active"],
  ["Anchor", "certificate hash proof"],
] as const;

function ActionLink({
  children,
  href,
  variant = "primary",
}: {
  children: React.ReactNode;
  href: string;
  variant?: "primary" | "secondary";
}) {
  const className =
    variant === "primary"
      ? "xupra-button-primary inline-flex w-full items-center justify-center rounded px-5 py-3 text-sm transition hover:-translate-y-0.5 sm:w-auto"
      : "xupra-button-secondary inline-flex w-full items-center justify-center rounded px-5 py-3 text-sm transition hover:-translate-y-0.5 sm:w-auto";

  if (href.startsWith("/")) {
    return (
      <Link className={className} href={href}>
        {children}
      </Link>
    );
  }

  return (
    <a className={className} href={href} rel={href.startsWith("http") ? "noreferrer" : undefined}>
      {children}
    </a>
  );
}

function CertificatePreview() {
  return (
    <section
      aria-label="Hosted KYA certificate preview"
      className="xupra-technical-graphic relative overflow-hidden rounded-lg border border-zinc-300 bg-white shadow-[0_30px_90px_rgba(15,23,42,0.1)]"
    >
      <div className="absolute inset-0 opacity-70 [background-image:linear-gradient(rgba(15,23,42,0.07)_1px,transparent_1px),linear-gradient(90deg,rgba(15,23,42,0.07)_1px,transparent_1px)] [background-size:32px_32px]" />
      <svg aria-hidden="true" className="absolute inset-0 h-full w-full" preserveAspectRatio="none" viewBox="0 0 720 620">
        <defs>
          <linearGradient id="kya-certificate-flow" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0%" stopColor="#10b981" stopOpacity="0.95" />
            <stop offset="52%" stopColor="#2563eb" stopOpacity="0.78" />
            <stop offset="100%" stopColor="#e87528" stopOpacity="0.92" />
          </linearGradient>
        </defs>
        <path className="xupra-flow-path" d="M82 150 C210 90 300 250 360 300 C430 360 520 214 642 292" fill="none" stroke="url(#kya-certificate-flow)" strokeWidth="3" />
        <path className="xupra-flow-path" d="M108 470 C210 360 292 430 360 330 C446 204 520 424 628 160" fill="none" stroke="url(#kya-certificate-flow)" strokeWidth="3" />
        <circle cx="82" cy="150" fill="#10b981" r="6" />
        <circle cx="642" cy="292" fill="#e87528" r="6" />
        <circle cx="108" cy="470" fill="#2563eb" r="6" />
        <circle cx="628" cy="160" fill="#7c3aed" r="6" />
      </svg>

      <div className="relative p-5 sm:p-6">
        <div className="rounded border border-zinc-300 bg-white/94 shadow-[0_20px_70px_rgba(15,23,42,0.1)] backdrop-blur">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-200 px-5 py-4">
            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-700">
                Hosted certificate
              </p>
              <p className="mt-2 break-all font-mono text-xs text-zinc-500">
                {getSampleCertificatePublicUrl()}
              </p>
            </div>
            <span className="border border-emerald-300 bg-emerald-50 px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-emerald-800">
              Active
            </span>
          </div>

          <dl className="grid gap-px bg-zinc-200 text-sm sm:grid-cols-2">
            {certificateFields.map(([label, value]) => (
              <div className="bg-white px-5 py-4" key={label}>
                <dt className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">{label}</dt>
                <dd className="mt-2 break-words text-zinc-950">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}

export default function KyaRegistryLandingPage() {
  return (
    <main className="min-h-screen overflow-x-hidden bg-[#f6f7f3] text-zinc-950">
      <section className="relative isolate overflow-hidden border-b border-zinc-300 bg-[#f6f7f3]">
        <div className="absolute inset-0 opacity-80 [background-image:linear-gradient(rgba(15,23,42,0.06)_1px,transparent_1px),linear-gradient(90deg,rgba(15,23,42,0.06)_1px,transparent_1px)] [background-size:36px_36px]" />
        <div className="absolute inset-0 bg-[linear-gradient(120deg,rgba(255,255,255,0.82),transparent_36%),radial-gradient(circle_at_12%_18%,rgba(0,201,139,0.16),transparent_28%),radial-gradient(circle_at_88%_18%,rgba(232,117,40,0.13),transparent_26%)]" />
        <div className="relative mx-auto grid max-w-7xl gap-12 px-5 py-16 sm:px-8 lg:grid-cols-[0.88fr_1.12fr] lg:px-10 lg:py-20">
          <section className="max-w-3xl pt-4">
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.22em] text-emerald-700">
              KYA for Agents and MCP
            </p>
            <h1 className="mt-5 max-w-4xl font-[family-name:var(--font-heading)] text-5xl font-semibold leading-[1.02] tracking-tight text-zinc-950 sm:text-6xl lg:text-7xl">
              Make agent systems verifiable before they transact.
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-8 text-zinc-700">
              Xupra KYA gives agents and MCP servers a hosted certificate, public verification API, live MCP trust handshake, wallet binding, registry listing, and optional blockchain proof.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <ActionLink href="/kya-registry/sample-certificate">View sample certificate</ActionLink>
              <ActionLink href="/kya-registry/standards" variant="secondary">
                Read the standard
              </ActionLink>
            </div>
            <div className="mt-10 grid gap-3 border-l border-zinc-300 pl-5 text-sm leading-7 text-zinc-600">
              <p>
                The official MCP Registry makes MCP servers discoverable. KYA adds the commercial trust layer: who operates the system, what endpoint is certified, which key and wallet are bound, and whether another agent should trust it before calling or paying it.
              </p>
              <p>
                Xupra does not force one payment rail. Stripe, x402, crypto, invoice, direct contracts, and future Xupra payment services can all sit behind the same KYA verification model.
              </p>
            </div>
          </section>

          <CertificatePreview />
        </div>
      </section>

      <section className="border-b border-zinc-300 bg-white">
        <div className="mx-auto grid max-w-7xl gap-8 px-5 py-16 sm:px-8 lg:grid-cols-[0.72fr_1.28fr] lg:px-10">
          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-orange-700">
              What we offer
            </p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-zinc-950 sm:text-4xl">
              A verifiable trust layer, not a replacement registry.
            </h2>
            <p className="mt-5 text-sm leading-7 text-zinc-600">
              KYA sits above discovery. It makes counterparties easier to inspect before a tool call, data exchange, wallet-signing request, or payment-related workflow.
            </p>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            {offerItems.map((item) => (
              <article className="rounded-lg border border-zinc-300 bg-[#f8faf8] p-5" key={item.title}>
                <h3 className="text-xl font-semibold text-zinc-950">{item.title}</h3>
                <p className="mt-3 text-sm leading-7 text-zinc-600">{item.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="border-b border-zinc-300 bg-[#e7ece8]">
        <div className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:px-10">
          <div className="grid gap-8 lg:grid-cols-[0.72fr_1.28fr] lg:items-start">
            <div>
              <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700">
                Agent vs MCP
              </p>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight text-zinc-950 sm:text-4xl">
                They are connected, but they are not the same thing.
              </h2>
              <p className="mt-5 text-sm leading-7 text-zinc-600">
                The distinction matters because agent-to-agent transactions need both sides: the endpoint being called and the actor deciding to trust it.
              </p>
            </div>
            <div className="grid gap-4 lg:grid-cols-3">
              {agentMcpDifferences.map((item) => (
                <article className="rounded-lg border border-zinc-300 bg-white p-5" key={item.title}>
                  <h3 className="text-xl font-semibold text-zinc-950">{item.title}</h3>
                  <p className="mt-3 text-sm leading-7 text-zinc-600">{item.body}</p>
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="border-b border-zinc-300 bg-white">
        <div className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:px-10">
          <div className="max-w-3xl">
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-orange-700">
              How the system works
            </p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-zinc-950 sm:text-4xl">
              Trust before transaction. Proof after transaction.
            </h2>
            <p className="mt-5 text-base leading-8 text-zinc-700">
              KYA combines hosted certificate lookup, policy evaluation, optional live challenge-response, and evidence records. The certificate tells another agent what was reviewed. The MCP handshake proves the live peer still controls the certified key.
            </p>
          </div>
          <div className="mt-8 grid gap-4 lg:grid-cols-4">
            {verificationFlow.map((item) => (
              <article className="rounded-lg border border-zinc-300 bg-[#f8faf8] p-5" key={item.title}>
                <p className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-zinc-500">
                  {item.label}
                </p>
                <h3 className="mt-4 text-xl font-semibold text-zinc-950">{item.title}</h3>
                <p className="mt-3 text-sm leading-7 text-zinc-600">{item.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="border-b border-zinc-300 bg-[#f6f7f3]">
        <div className="mx-auto grid max-w-7xl gap-8 px-5 py-16 sm:px-8 lg:grid-cols-[0.86fr_1.14fr] lg:px-10">
          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700">
              Trust infrastructure
            </p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-zinc-950 sm:text-4xl">
              AWS signs and hosts the private trust boundary. Blockchain anchors public hashes.
            </h2>
            <p className="mt-5 text-sm leading-7 text-zinc-600">
              Customer evidence, surveys, private review notes, and payment references stay off-chain. The chain is used for public proof that a certificate or ledger root existed at a point in time.
            </p>
          </div>
          <div className="grid gap-px overflow-hidden rounded-lg border border-zinc-300 bg-zinc-200 sm:grid-cols-2">
            {trustStack.map(([title, body]) => (
              <article className="bg-white px-5 py-5" key={title}>
                <h3 className="text-xl font-semibold text-zinc-950">{title}</h3>
                <p className="mt-3 text-sm leading-7 text-zinc-600">{body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-[#101414] text-white">
        <div className="mx-auto grid max-w-7xl gap-8 px-5 py-16 sm:px-8 lg:grid-cols-[0.75fr_1.25fr] lg:px-10">
          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-emerald-300">
              Verification endpoints
            </p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              A certificate humans can inspect and agents can verify.
            </h2>
            <p className="mt-5 text-sm leading-7 text-zinc-300">
              The sample certificate shows the public fields. Live certificates expose the same shape through a hosted page and machine-readable API.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <ActionLink href="/kya-registry/sample-certificate">Sample page</ActionLink>
              <ActionLink href={getSampleCertificateApiUrl()} variant="secondary">
                Sample JSON
              </ActionLink>
            </div>
          </div>
          <div className="xupra-dark-surface grid gap-3 rounded-lg border border-zinc-700 bg-[#101414] p-5 font-mono text-xs leading-6 text-zinc-300">
            <p className="break-all">{getSampleCertificatePublicUrl()}</p>
            <p className="break-all">https://xupracorp.com/.well-known/kya-registry.json</p>
            <p className="break-all">https://xupracorp.com/api/kya-registry/v1/mcp</p>
            <p className="break-all">kya_prepare_handshake / kya_verify_handshake / kya_evaluate_policy</p>
          </div>
        </div>
      </section>
    </main>
  );
}

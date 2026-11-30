import Link from "next/link";
import { headers } from "next/headers";
import type { Metadata } from "next";
import type { ReactNode } from "react";

import { DryLakeLogo } from "@/components/drylake-logo";
import {
  getConfiguredAppUrlForPath,
  isConfiguredMarketingHost,
  normalizeHost,
} from "@/lib/site-hosts";

const showcaseItems = [
  {
    title: "Scan MCP configs and secret names",
    eyebrow: "Local scan",
    description: "DryLake reads MCP servers, skills, and secret-like names before a coding agent runs. The report keeps the name and the path.",
    src: "/marketplace/extension/media/guard-security.gif?v=20261130b",
    video: "/marketplace/extension/media/guard-security.mp4?v=20261130b",
    alt: "DryLake scan of MCP servers and secret names",
    tone: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  {
    title: "Seal the value out of the project",
    eyebrow: "AES-256-GCM",
    description: "A sealed secret becomes a placeholder in the file. The value is sealed outside the workspace. RSA is not used.",
    src: "/marketplace/extension/media/guard-paid-features.gif?v=20261130b",
    video: "/marketplace/extension/media/guard-paid-features.mp4?v=20261130b",
    alt: "DryLake seal flow for a workspace secret",
    tone: "border-orange-200 bg-orange-50 text-orange-800",
  },
  {
    title: "Recheck on your timer",
    eyebrow: "Your Claude or Codex",
    description: "Every 5 minutes, 10 minutes, or hour, DryLake runs the scan again and asks the Claude or Codex already on your machine to review the redacted result.",
    src: "/marketplace/extension/media/agent-control.gif?v=20261130b",
    video: "/marketplace/extension/media/agent-control.mp4?v=20261130b",
    alt: "DryLake scheduled security audit",
    tone: "border-sky-200 bg-sky-50 text-sky-800",
  },
  {
    title: "Name the owner of each agent",
    eyebrow: "Agent ID",
    description: "Every MCP server DryLake finds gets an owner. A high-risk server waits until you approve it. The $40 plan saves that record.",
    src: "/marketplace/extension/media/agent-id.gif?v=20261130b",
    video: "/marketplace/extension/media/agent-id.mp4?v=20261130b",
    alt: "DryLake Agent ID owner and approval list",
    tone: "border-violet-200 bg-violet-50 text-violet-800",
  },
] as const;

const productLayers = [
  {
    title: "Scan",
    body: "Find MCP servers, skills, and secret-like names on this machine.",
    accent: "from-emerald-500/30 to-emerald-500/5 border-emerald-400/20",
  },
  {
    title: "Seal",
    body: "Move a secret out of the file and seal it with AES-256-GCM.",
    accent: "from-orange-500/30 to-orange-500/5 border-orange-400/20",
  },
  {
    title: "Scheduled audit",
    body: "Ask your Claude or Codex, on the interval you set, whether anything new is at risk.",
    accent: "from-sky-500/30 to-sky-500/5 border-sky-400/20",
  },
  {
    title: "Agent ID",
    body: "Name an owner for each MCP server and approve the high-risk ones. The $40 plan saves the record.",
    accent: "from-violet-500/30 to-violet-500/5 border-violet-400/20",
  },
] as const;

function HeroChip({ children }: { children: string }) {
  return (
    <span className="rounded-full border border-zinc-300 bg-white/90 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-700 transition hover:border-zinc-500 hover:text-zinc-950">
      {children}
    </span>
  );
}

function ActionLink({
  children,
  href,
  variant = "primary",
}: {
  children: ReactNode;
  href: string;
  variant?: "primary" | "secondary";
}) {
  const className =
    variant === "primary"
      ? "xupra-button-primary rounded-md px-5 py-3 text-sm transition hover:-translate-y-0.5"
      : "xupra-button-secondary rounded-md px-5 py-3 text-sm transition hover:-translate-y-0.5";

  if (href.startsWith("/")) {
    return (
      <Link className={className} href={href}>
        {children}
      </Link>
    );
  }

  return (
    <a className={className} href={href} rel="noreferrer" target="_blank">
      {children}
    </a>
  );
}

function WorkflowShowcase() {
  return (
    <section className="grid gap-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-700">
            VS Code + Cursor workflow
          </p>
          <h2 className="mt-2 text-xl font-semibold text-zinc-950">Scan, seal, and recheck</h2>
        </div>
      </div>

      <div className="grid gap-4">
        {showcaseItems.map((item) => (
          <article
            key={item.title}
            className="group overflow-hidden rounded-2xl border border-zinc-300 bg-white shadow-[0_18px_50px_rgba(15,23,42,0.08)] transition duration-300 hover:-translate-y-1 hover:border-zinc-500"
          >
            <div className="flex items-center justify-between gap-3 border-b border-zinc-200 px-4 py-3">
              <div>
                <span className={`inline-flex rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] ${item.tone}`}>
                  {item.eyebrow}
                </span>
                <h3 className="mt-3 text-lg font-semibold text-zinc-950">{item.title}</h3>
              </div>
            </div>
            <video
              autoPlay
              muted
              loop
              playsInline
              poster={item.src}
              aria-label={item.alt}
              className="aspect-video w-full bg-[#080b0a] object-cover object-top"
            >
              <source src={item.video} type="video/mp4" />
            </video>
            <p className="px-4 py-4 text-sm leading-7 text-zinc-600">{item.description}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

function ProductLayers() {
  return (
    <section className="border-t border-zinc-300 bg-white px-5 py-16 sm:px-8 lg:px-10">
      <div className="mx-auto max-w-7xl">
        <div className="max-w-3xl">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-zinc-500">One product</p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight text-zinc-950 sm:text-4xl">
            One product. Scan the agent setup, then keep the secrets out of it.
          </h2>
        </div>
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {productLayers.map((item) => (
            <article
              key={item.title}
              className={`rounded-2xl border bg-gradient-to-br ${item.accent} p-6 shadow-[0_18px_50px_rgba(0,0,0,0.22)] transition duration-300 hover:-translate-y-1 hover:border-zinc-500`}
            >
              <h3 className="text-xl font-semibold text-zinc-950">{item.title}</h3>
              <p className="mt-3 text-sm leading-7 text-zinc-600">{item.body}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function HomeExperience({ marketing }: { marketing: boolean }) {
  const appHref = (pathname: string, search = "") =>
    marketing ? getConfiguredAppUrlForPath(pathname, search) : pathname;
  const pricingHref = appHref("/pricing");
  const guardHref = appHref("/guard");
  const installHref = appHref("/extensions/install");

  return (
    <main className="min-h-screen bg-[#f6f7f3] text-zinc-950">
      <section className="relative overflow-hidden border-b border-zinc-300">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_12%_18%,rgba(0,201,139,0.15),transparent_28%),radial-gradient(circle_at_86%_10%,rgba(232,117,40,0.13),transparent_26%),linear-gradient(180deg,#f6f7f3_0%,#ffffff_52%,#f6f7f3_100%)]" />
        <div className="absolute inset-0 opacity-[0.72] [background-image:linear-gradient(rgba(15,23,42,0.06)_1px,transparent_1px),linear-gradient(90deg,rgba(15,23,42,0.06)_1px,transparent_1px)] [background-size:28px_28px]" />

        <div className="relative mx-auto grid max-w-7xl gap-12 px-5 py-16 sm:px-8 lg:grid-cols-[0.78fr_1.22fr] lg:px-10 lg:py-20">
          <section className="max-w-3xl pt-4">
            <DryLakeLogo className="mb-8 h-20 w-auto sm:h-24" priority tone="dark" />
            <div className="mb-6 flex flex-wrap gap-2">
              <HeroChip>Local scan</HeroChip>
              <HeroChip>AES-256-GCM</HeroChip>
              <HeroChip>$10 or $40</HeroChip>
            </div>
            <h1 className="max-w-4xl text-5xl font-semibold leading-[1.02] text-zinc-950 sm:text-6xl lg:text-7xl">
              Secrets and MCP security for coding agents.
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-8 text-zinc-700 sm:text-lg">
              DryLake scans MCP configs and secret-like names on your machine, seals the values out of the project, and
              asks your Claude or Codex on a timer whether anything new leaked. Fix with AI is $10 a month. Agent ID is $40 a month and names an owner for each MCP server.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <ActionLink href={pricingHref}>View membership</ActionLink>
              <ActionLink href={installHref} variant="secondary">
                Install extension
              </ActionLink>
              <ActionLink href={guardHref} variant="secondary">
                Learn Guard
              </ActionLink>
              <ActionLink href={pricingHref} variant="secondary">
                View pricing
              </ActionLink>
            </div>
          </section>

          <WorkflowShowcase />
        </div>
      </section>

      <ProductLayers />
    </main>
  );
}

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: {
      absolute: "DryLake",
    },
    description:
      "DryLake scans MCP servers and secrets, seals values with AES-256-GCM, and rechecks on a timer with your Claude or Codex.",
  };
}

export default async function Home() {
  const requestHeaders = await headers();
  const requestHost = normalizeHost(
    requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host"),
  );

  return <HomeExperience marketing={isConfiguredMarketingHost(requestHost)} />;
}

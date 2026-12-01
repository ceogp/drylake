import type { Metadata } from "next";
import Link from "next/link";

import { requireCompletedOnboardingAppContextForPage } from "@/lib/services/current-user";
import { getEntitlementsForOrganization } from "@/lib/services/entitlements";
import { SECURITY_PLAN_LABEL, securityPlanForTier } from "@/lib/services/security-plan";

import { KeyCreator } from "./key-creator";

export const metadata: Metadata = { title: "API keys", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function ApiKeysPage() {
  const context = await requireCompletedOnboardingAppContextForPage("/app/api-keys");
  const { resolved } = await getEntitlementsForOrganization(context.organization.id);
  const plan = securityPlanForTier(resolved.plan);
  return (
    <main className="min-h-screen bg-[#090a0a] px-5 py-12 text-zinc-100 md:px-8">
      <section className="mx-auto flex w-full max-w-4xl flex-col gap-6">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-emerald-300">DryLake MCP server</p>
          <h1 className="mt-3 text-4xl font-semibold text-zinc-50">API keys</h1>
          <p className="mt-3 text-base leading-7 text-zinc-400">
            Connect Hermes Agent, Claude Code, Cursor or any MCP client to the hosted DryLake MCP server. Your plan:{" "}
            <span className="font-semibold text-zinc-100">{SECURITY_PLAN_LABEL[plan]}</span>.{" "}
            {plan === "free" ? (
              <>Security checks are included; AI fixes need <Link className="text-emerald-300 underline" href="/pricing">Pro (7-day free trial)</Link>.</>
            ) : plan === "pro" ? (
              "Security checks and DryLake AI fixes are included."
            ) : (
              "All tools are included, including the organization audit log."
            )}{" "}
            <Link className="text-emerald-300 underline" href="/mcp">How it works</Link>
          </p>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-[#111414] p-6">
          <KeyCreator />
        </div>
      </section>
    </main>
  );
}

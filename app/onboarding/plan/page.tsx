import Link from "next/link";
import { redirect } from "next/navigation";

import { createCheckoutAction } from "@/app/actions";
import { getEntitlementsForOrganization } from "@/lib/services/entitlements";
import { requireCurrentAppContextForPage } from "@/lib/services/current-user";

function normalizeSearchValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

function safeReturnPath(value: string | string[] | undefined) {
  const rawValue = normalizeSearchValue(value).trim();

  if (!rawValue || !rawValue.startsWith("/") || rawValue.startsWith("//")) {
    return "/skills";
  }

  try {
    const parsed = new URL(rawValue, "http://xupra.local");
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return "/skills";
  }
}

export default async function OnboardingPlanPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>> | Record<string, string | string[] | undefined>;
}) {
  const resolvedSearchParams = await Promise.resolve(searchParams ?? {});
  const returnTo = safeReturnPath(resolvedSearchParams.returnTo);
  const context = await requireCurrentAppContextForPage(
    `/onboarding/plan?returnTo=${encodeURIComponent(returnTo)}`,
  );

  if (!context.user.profile?.onboardingCompletedAt) {
    redirect(`/onboarding/profile?returnTo=${encodeURIComponent(returnTo)}`);
  }

  const { entitlements, resolved } = await getEntitlementsForOrganization(context.organization.id, { userId: context.user.id });
  const paidActive =
    Boolean(entitlements.canUseFixWithAI) ||
    Boolean(entitlements.canUseApprovedUpload) ||
    Boolean(entitlements.canUseDeepCloudAnalysis) ||
    Boolean(entitlements.canUseLocalWatchdog);
  const agentIdActive = resolved.plan === "security_pro" || resolved.plan === "team_security" || resolved.plan === "enterprise";
  const continueHref = returnTo;

  return (
    <main className="min-h-screen bg-[#090a0a] px-5 py-12 text-zinc-100 md:px-8">
      <section className="mx-auto flex w-full max-w-3xl flex-col gap-8">
        <header className="rounded-2xl border border-zinc-800 bg-[#111414] p-8 shadow-2xl shadow-black/40">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-emerald-300">
            Membership
          </p>
          <h1 className="mt-4 font-[family-name:var(--font-heading)] text-5xl font-semibold leading-tight text-zinc-50">
            Choose $10 or $40 a month.
          </h1>
          <p className="mt-4 text-lg leading-8 text-zinc-300">
            Membership is Fix with AI. Agent ID adds a named owner and an approval record for each MCP server.
            Hosted planning uses Claude Sonnet 5.5.
          </p>
        </header>

        <div className="grid gap-6 md:grid-cols-2">
          <article className="rounded-2xl border border-emerald-400/50 bg-zinc-950 p-8 shadow-2xl shadow-emerald-900/20">
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-emerald-300">$10 / month</p>
            <h2 className="mt-3 text-2xl font-semibold text-zinc-50">Membership</h2>
            <div className="mt-4 grid gap-3 text-sm text-zinc-300">
              <div className="rounded border border-zinc-800 bg-[#111414] px-4 py-3">Fix with AI</div>
              <div className="rounded border border-zinc-800 bg-[#111414] px-4 py-3">Approved cloud review and saved reports</div>
            </div>
            <div className="mt-8">
              {paidActive ? (
                <Link className="inline-flex rounded-md bg-emerald-400 px-5 py-3 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-300" href={continueHref}>
                  Membership is active
                </Link>
              ) : (
                <form action={createCheckoutAction}>
                  <input name="organizationId" type="hidden" value={context.organization.id} />
                  <input name="plan" type="hidden" value="pro" />
                  <input name="returnPath" type="hidden" value={returnTo} />
                  <button className="inline-flex rounded-md bg-emerald-400 px-5 py-3 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-300" type="submit">
                    Continue for $10
                  </button>
                </form>
              )}
            </div>
          </article>
          <article className="rounded-2xl border border-sky-400/50 bg-zinc-950 p-8 shadow-2xl shadow-sky-900/20">
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-sky-300">$40 / month</p>
            <h2 className="mt-3 text-2xl font-semibold text-zinc-50">Agent ID</h2>
            <div className="mt-4 grid gap-3 text-sm text-zinc-300">
              <div className="rounded border border-zinc-800 bg-[#111414] px-4 py-3">Everything in membership</div>
              <div className="rounded border border-zinc-800 bg-[#111414] px-4 py-3">Owner and approval record for each MCP server</div>
            </div>
            <div className="mt-8">
              {agentIdActive ? (
                <Link className="inline-flex rounded-md bg-sky-400 px-5 py-3 text-sm font-semibold text-zinc-950 transition hover:bg-sky-300" href={continueHref}>
                  Agent ID is active
                </Link>
              ) : (
                <form action={createCheckoutAction}>
                  <input name="organizationId" type="hidden" value={context.organization.id} />
                  <input name="plan" type="hidden" value="security_pro" />
                  <input name="returnPath" type="hidden" value={returnTo} />
                  <button className="inline-flex rounded-md bg-sky-400 px-5 py-3 text-sm font-semibold text-zinc-950 transition hover:bg-sky-300" type="submit">
                    Continue for $40
                  </button>
                </form>
              )}
            </div>
          </article>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-zinc-800 bg-[#111414] p-6">
          <p className="max-w-xl text-sm leading-7 text-zinc-300">
            The scan, the seal, and the timer stay on this machine without a card.
          </p>
          <Link className="inline-flex rounded-md border border-zinc-600 px-5 py-3 text-sm font-semibold text-zinc-100 transition hover:border-emerald-300 hover:text-emerald-200" href={continueHref}>
            Continue free
          </Link>
        </div>
      </section>
    </main>
  );
}

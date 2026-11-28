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

  const { entitlements } = await getEntitlementsForOrganization(context.organization.id, { userId: context.user.id });
  const paidActive =
    Boolean(entitlements.canUseFixWithAI) ||
    Boolean(entitlements.canUseApprovedUpload) ||
    Boolean(entitlements.canUseDeepCloudAnalysis) ||
    Boolean(entitlements.canUseLocalWatchdog);
  const continueHref = returnTo;

  return (
    <main className="min-h-screen bg-[#090a0a] px-5 py-12 text-zinc-100 md:px-8">
      <section className="mx-auto flex w-full max-w-3xl flex-col gap-8">
        <header className="rounded-2xl border border-zinc-800 bg-[#111414] p-8 shadow-2xl shadow-black/40">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-emerald-300">
            Membership
          </p>
          <h1 className="mt-4 font-[family-name:var(--font-heading)] text-5xl font-semibold leading-tight text-zinc-50">
            Start DryLake for $10 a month.
          </h1>
          <p className="mt-4 text-lg leading-8 text-zinc-300">
            Hosted planning uses Claude Sonnet 5.5. Guard remediation, approved upload, and saved reports are included.
            There is no free model tier.
          </p>
        </header>

        <article className="rounded-2xl border border-emerald-400/50 bg-zinc-950 p-8 shadow-2xl shadow-emerald-900/20">
          <div className="grid gap-3 text-sm text-zinc-300">
            <div className="rounded border border-zinc-800 bg-[#111414] px-4 py-3">Claude Sonnet 5.5 hosted planning</div>
            <div className="rounded border border-zinc-800 bg-[#111414] px-4 py-3">Guard review and Fix with AI</div>
            <div className="rounded border border-zinc-800 bg-[#111414] px-4 py-3">Deep Cloud Analysis, saved reports, and Watchdog</div>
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
                  Continue to checkout
                </button>
              </form>
            )}
          </div>
        </article>
      </section>
    </main>
  );
}

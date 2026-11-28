import { prisma } from "@/lib/prisma";
import { foundationPlanningModel } from "@/lib/services/ai-model-selection";
import { getEntitlementsForOrganization } from "@/lib/services/entitlements";

export type RunbookPlanningAccess = {
  tier: "foundation";
  model: string;
};

const PAID_PLANNING_TIERS = new Set(["pro", "security_pro", "team_security", "enterprise"]);

export class PaidMembershipRequiredError extends Error {
  constructor() {
    super("DryLake hosted planning requires a paid membership.");
    this.name = "PaidMembershipRequiredError";
  }
}

export async function resolveRunbookPlanningAccess(organizationId: string): Promise<RunbookPlanningAccess> {
  const [{ entitlements, subscription }, organization] = await Promise.all([
    getEntitlementsForOrganization(organizationId),
    prisma.organization.findUnique({
      where: { id: organizationId },
      select: { tier: true },
    }),
  ]);

  const entitlementAccess = Boolean(entitlements.xupra_pro_ai);
  const subscriptionTier = String(subscription?.tier ?? "").toLowerCase();
  const organizationTier = String(organization?.tier ?? "").toLowerCase();
  const tierFallbackAccess = PAID_PLANNING_TIERS.has(subscriptionTier) || PAID_PLANNING_TIERS.has(organizationTier);

  if (!entitlementAccess && tierFallbackAccess) {
    console.warn("[runbook-planning-access] enabling foundation model via paid-tier fallback", {
      organizationId,
      subscriptionTier: subscription?.tier ?? null,
      organizationTier: organization?.tier ?? null,
    });
  }

  if (!entitlementAccess && !tierFallbackAccess) {
    throw new PaidMembershipRequiredError();
  }

  return { tier: "foundation", model: foundationPlanningModel() };
}

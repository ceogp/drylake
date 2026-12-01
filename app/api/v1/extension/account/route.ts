import { internalError, ok, unauthorized } from "@/lib/api/http";
import { prisma } from "@/lib/prisma";
import { getEntitlementsForOrganization } from "@/lib/services/entitlements";
import {
  getRequestOrganizationContext,
  INVALID_EXTENSION_TOKEN_ERROR,
  REQUEST_AUTHENTICATION_REQUIRED_ERROR,
} from "@/lib/services/request-organization";
import { SECURITY_PLAN_LABEL, securityCapabilities, securityPlanForTier } from "@/lib/services/security-plan";

export const dynamic = "force-dynamic";

/** The extension calls this on start and after checkout to learn who is signed in and which plan they have. */
export async function GET(request: Request) {
  try {
    const context = await getRequestOrganizationContext(request);
    const [user, organization, { resolved }] = await Promise.all([
      prisma.user.findUnique({ where: { id: context.userId }, select: { email: true } }),
      prisma.organization.findUnique({ where: { id: context.organizationId }, select: { id: true, name: true, tier: true } }),
      getEntitlementsForOrganization(context.organizationId, { userId: context.userId }),
    ]);
    const plan = securityPlanForTier(resolved.plan);

    return ok({
      user: { email: user?.email ?? null },
      organization: organization ? { id: organization.id, name: organization.name, tier: organization.tier } : null,
      plan: resolved.plan,
      securityPlan: plan,
      planLabel: SECURITY_PLAN_LABEL[plan],
      capabilities: { ...securityCapabilities(plan), canUseFixWithAI: securityCapabilities(plan).canUseFixWithAI || resolved.canUseFixWithAI },
      billing: { status: resolved.billingStatus, currentPeriodEnd: resolved.currentPeriodEnd ?? null },
    });
  } catch (error) {
    if (error instanceof Error && (error.message === REQUEST_AUTHENTICATION_REQUIRED_ERROR || error.message === INVALID_EXTENSION_TOKEN_ERROR)) {
      return unauthorized("Sign in to DryLake again.");
    }
    console.error(error);
    return internalError("Failed to load the DryLake account");
  }
}

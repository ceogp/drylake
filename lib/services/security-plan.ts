import { normalizePlanTier, type PlanTier } from "@/lib/services/entitlements";

/**
 * DryLake Security sells three plans. They map onto the existing Stripe tiers so no price IDs change:
 *   Free        → "free"
 *   Pro  $10/mo → "pro"            (STRIPE_PRO_PRICE_ID)
 *   Enterprise $40/mo → "security_pro" (STRIPE_SECURITY_PRO_PRICE_ID), plus legacy "team_security"/"enterprise"
 */
export type SecurityPlan = "free" | "pro" | "enterprise";

export function securityPlanForTier(tier: string | null | undefined): SecurityPlan {
  const plan: PlanTier = normalizePlanTier(tier);
  if (plan === "security_pro" || plan === "team_security" || plan === "enterprise") return "enterprise";
  if (plan === "pro") return "pro";
  return "free";
}

export const SECURITY_PLAN_LABEL: Record<SecurityPlan, string> = {
  free: "Free",
  pro: "Pro · AI Fix",
  enterprise: "Enterprise",
};

export function securityCapabilities(plan: SecurityPlan) {
  return {
    canScan: true,
    canFixWithOwnAI: true,
    canUseFixWithAI: plan !== "free",
    canUseAuditLog: plan === "enterprise",
    canUseAgentId: plan === "enterprise",
    canUseTeamBaseline: plan === "enterprise",
  };
}

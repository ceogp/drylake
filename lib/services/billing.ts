import Stripe from "stripe";

import {
  syncTrustInvoiceFromStripeInvoice,
  syncTrustSubscriptionFromStripeSubscription,
} from "@/KYAregistry/services/billing";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { recordAuditEvent } from "@/lib/services/audit";
import { type PlanTier } from "@/lib/services/entitlements";

function getSafeReturnPath(value: string | null | undefined) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) {
    return null;
  }

  try {
    const parsed = new URL(value, "http://localhost");
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return null;
  }
}

function getStripeClient() {
  if (!env.STRIPE_SECRET_KEY) {
    return null;
  }

  return new Stripe(env.STRIPE_SECRET_KEY);
}

export function entitlementsForTier(tier: string) {
  switch (tier) {
    case "pro":
      return {
        canUseHostedPlanning: true,
        canUseFixWithAI: true,
        canUseApprovedUpload: true,
        canUseDeepCloudAnalysis: true,
        canUseSuspiciousArtifactScan: true,
        canUseLocalWatchdog: true,
        canCreateTeam: false,
        canUseTeamBaseline: false,
        canUseContinuousWatch: false,
        canManageTeamPolicy: false,
        xupra_pro_ai: true,
        session_cloud_sync: true,
        pr_summary_generation: true,
      };
    case "security_pro":
      return {
        canUseHostedPlanning: true,
        canUseFixWithAI: true,
        canUseApprovedUpload: true,
        canUseDeepCloudAnalysis: true,
        canUseSuspiciousArtifactScan: true,
        canUseLocalWatchdog: true,
        canCreateTeam: false,
        canUseTeamBaseline: false,
        canUseContinuousWatch: false,
        canManageTeamPolicy: false,
        xupra_pro_ai: true,
        session_cloud_sync: true,
        pr_summary_generation: true,
      };
    case "team_security":
      return {
        canUseHostedPlanning: true,
        canUseFixWithAI: true,
        canUseApprovedUpload: true,
        canUseDeepCloudAnalysis: true,
        canUseSuspiciousArtifactScan: true,
        canUseLocalWatchdog: true,
        canCreateTeam: true,
        canUseTeamBaseline: true,
        canUseContinuousWatch: true,
        canManageTeamPolicy: true,
        xupra_pro_ai: true,
        session_cloud_sync: true,
        pr_summary_generation: true,
      };
    case "enterprise":
      return {
        canUseHostedPlanning: true,
        canUseFixWithAI: true,
        canUseApprovedUpload: true,
        canUseDeepCloudAnalysis: true,
        canUseSuspiciousArtifactScan: true,
        canUseLocalWatchdog: true,
        canCreateTeam: true,
        canUseTeamBaseline: true,
        canUseContinuousWatch: true,
        canManageTeamPolicy: true,
        xupra_pro_ai: true,
        session_cloud_sync: true,
        pr_summary_generation: true,
      };
    default:
      return {
        canUseHostedPlanning: false,
        canUseFixWithAI: false,
        canUseApprovedUpload: false,
        canUseDeepCloudAnalysis: false,
        canUseSuspiciousArtifactScan: true,
        canUseLocalWatchdog: false,
        canCreateTeam: false,
        canUseTeamBaseline: false,
        canUseContinuousWatch: false,
        canManageTeamPolicy: false,
        xupra_pro_ai: false,
        session_cloud_sync: false,
        pr_summary_generation: false,
      };
  }
}

async function upsertSubscriptionFromStripe(params: {
  stripeCustomerId?: string | null;
  stripeSubscriptionId: string;
  stripePriceId?: string | null;
  status: string;
  currentPeriodEndsAt?: Date | null;
  cancelAtPeriodEnd?: boolean;
}) {
  const organization = await prisma.organization.findFirst({
    where: {
      OR: [
        params.stripeCustomerId ? { subscriptions: { some: { stripeCustomerId: params.stripeCustomerId } } } : undefined,
        { subscriptions: { some: { stripeSubscriptionId: params.stripeSubscriptionId } } },
      ].filter(Boolean) as unknown as [],
    },
    include: {
      subscriptions: true,
    },
  });

  if (!organization) {
    return null;
  }

  const tier = tierForStripePriceId(params.stripePriceId);

  return prisma.subscription.upsert({
    where: { organizationId: organization.id },
    update: {
      provider: "stripe",
      tier,
      status: params.status,
      stripeCustomerId: params.stripeCustomerId ?? undefined,
      stripeSubscriptionId: params.stripeSubscriptionId,
      stripePriceId: params.stripePriceId ?? undefined,
      currentPeriodEndsAt: params.currentPeriodEndsAt ?? undefined,
      cancelAtPeriodEnd: Boolean(params.cancelAtPeriodEnd),
      entitlementsJson: entitlementsForTier(tier),
    },
    create: {
      organizationId: organization.id,
      provider: "stripe",
      tier,
      status: params.status,
      stripeCustomerId: params.stripeCustomerId ?? null,
      stripeSubscriptionId: params.stripeSubscriptionId,
      stripePriceId: params.stripePriceId ?? null,
      currentPeriodEndsAt: params.currentPeriodEndsAt ?? null,
      cancelAtPeriodEnd: Boolean(params.cancelAtPeriodEnd),
      entitlementsJson: entitlementsForTier(tier),
      limitsJson: {},
    },
  });
}

async function upsertSubscriptionForOrganization(params: {
  organizationId: string;
  stripeCustomerId?: string | null;
  stripeSubscriptionId?: string | null;
  stripePriceId?: string | null;
  status: string;
  currentPeriodEndsAt?: Date | null;
  cancelAtPeriodEnd?: boolean;
}) {
  const tier = tierForStripePriceId(params.stripePriceId);

  return prisma.subscription.upsert({
    where: { organizationId: params.organizationId },
    update: {
      provider: "stripe",
      tier,
      status: params.status,
      stripeCustomerId: params.stripeCustomerId ?? undefined,
      stripeSubscriptionId: params.stripeSubscriptionId ?? undefined,
      stripePriceId: params.stripePriceId ?? undefined,
      currentPeriodEndsAt: params.currentPeriodEndsAt ?? undefined,
      cancelAtPeriodEnd: Boolean(params.cancelAtPeriodEnd),
      entitlementsJson: entitlementsForTier(tier),
    },
    create: {
      organizationId: params.organizationId,
      provider: "stripe",
      tier,
      status: params.status,
      stripeCustomerId: params.stripeCustomerId ?? null,
      stripeSubscriptionId: params.stripeSubscriptionId ?? null,
      stripePriceId: params.stripePriceId ?? null,
      currentPeriodEndsAt: params.currentPeriodEndsAt ?? null,
      cancelAtPeriodEnd: Boolean(params.cancelAtPeriodEnd),
      entitlementsJson: entitlementsForTier(tier),
      limitsJson: {},
    },
  });
}

export const PRO_TRIAL_DAYS = 7;

export async function createCheckoutSession(params: {
  organizationId: string;
  userEmail: string;
  userId?: string;
  priceLookup: "pro" | "security_pro" | "team_security" | "enterprise";
  billingContext?: "user" | "team";
  returnTo?: string | null;
  extensionReturnUri?: string | null;
  successUrl?: string;
  cancelUrl?: string;
}) {
  const stripe = getStripeClient();

  if (!stripe) {
    return { configured: false as const };
  }

  const priceId = priceIdForTier(params.priceLookup);

  if (!priceId) {
    return { configured: false as const };
  }

  const subscription = await prisma.subscription.findUnique({
    where: { organizationId: params.organizationId },
  });

  const existingCustomerId = subscription?.stripeCustomerId ?? undefined;
  // Pro starts with a 7-day free trial, once per organization (never after a previous paid subscription).
  const trialEligible = params.priceLookup === "pro" && !subscription?.stripeSubscriptionId;
  const session = await stripe.checkout.sessions.create({
    ...(trialEligible ? { subscription_data: { trial_period_days: PRO_TRIAL_DAYS } } : {}),
    mode: "subscription",
    line_items: [
      {
        price: priceId,
        quantity: 1,
      },
    ],
    ...(existingCustomerId ? { customer: existingCustomerId } : { customer_email: params.userEmail }),
    success_url: params.successUrl ?? `${env.APP_BASE_URL}/billing?success=1`,
    cancel_url: params.cancelUrl ?? `${env.APP_BASE_URL}/billing?canceled=1`,
    metadata: {
      organizationId: params.organizationId,
      drylake_user_id: params.userId ?? "",
      drylake_team_id: params.billingContext === "team" ? params.organizationId : "",
      plan: params.priceLookup,
      billing_context: params.billingContext ?? "user",
      return_to: params.returnTo ?? "",
      extension_return_uri: params.extensionReturnUri ?? "",
    },
  });

  return {
    configured: true as const,
    url: session.url,
  };
}

function priceIdForTier(tier: PlanTier) {
  switch (tier) {
    case "pro":
      return env.STRIPE_PRO_PRICE_ID;
    case "security_pro":
      return env.STRIPE_SECURITY_PRO_PRICE_ID;
    case "team_security":
      return env.STRIPE_TEAM_SECURITY_PRICE_ID;
    case "enterprise":
      return env.STRIPE_ENTERPRISE_PRICE_ID;
    default:
      return null;
  }
}

function tierForStripePriceId(priceId: string | null | undefined): PlanTier {
  if (priceId && env.STRIPE_ENTERPRISE_PRICE_ID && priceId === env.STRIPE_ENTERPRISE_PRICE_ID) {
    return "enterprise";
  }
  if (priceId && env.STRIPE_TEAM_SECURITY_PRICE_ID && priceId === env.STRIPE_TEAM_SECURITY_PRICE_ID) {
    return "team_security";
  }
  if (priceId && env.STRIPE_SECURITY_PRO_PRICE_ID && priceId === env.STRIPE_SECURITY_PRO_PRICE_ID) {
    return "security_pro";
  }
  if (priceId && env.STRIPE_PRO_PRICE_ID && priceId === env.STRIPE_PRO_PRICE_ID) {
    return "pro";
  }
  return "free";
}

export async function createBillingPortalSession(params: {
  organizationId: string;
  returnPath?: string | null;
}) {
  const stripe = getStripeClient();

  if (!stripe) {
    return { configured: false as const };
  }

  const subscription = await prisma.subscription.findUnique({
    where: { organizationId: params.organizationId },
  });

  if (!subscription?.stripeCustomerId) {
    return { configured: false as const };
  }

  const returnPath = getSafeReturnPath(params.returnPath);

  const session = await stripe.billingPortal.sessions.create({
    customer: subscription.stripeCustomerId,
    return_url: `${env.APP_BASE_URL}${returnPath || "/billing"}`,
  });

  return {
    configured: true as const,
    url: session.url,
  };
}

export async function handleStripeWebhook(rawBody: string, signature: string) {
  const stripe = getStripeClient();

  if (!stripe || !env.STRIPE_WEBHOOK_SECRET) {
    throw new Error("Stripe webhook is not configured");
  }

  const event = stripe.webhooks.constructEvent(rawBody, signature, env.STRIPE_WEBHOOK_SECRET);

  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session;
      const organizationId = session.metadata?.drylake_team_id || session.metadata?.organizationId;

      if (organizationId && session.customer) {
        const stripeCustomerId = String(session.customer);
        const stripeSubscriptionId =
          typeof session.subscription === "string" ? session.subscription : session.subscription?.id ?? null;

        if (stripeSubscriptionId) {
          const stripeSubscription = await stripe.subscriptions.retrieve(stripeSubscriptionId);
          const priceId = stripeSubscription.items.data[0]?.price?.id ?? null;

          await upsertSubscriptionForOrganization({
            organizationId,
            stripeCustomerId,
            stripeSubscriptionId,
            stripePriceId: priceId,
            status: stripeSubscription.status,
            currentPeriodEndsAt: stripeSubscription.items.data[0]?.current_period_end
              ? new Date(stripeSubscription.items.data[0].current_period_end * 1000)
              : null,
            cancelAtPeriodEnd: stripeSubscription.cancel_at_period_end,
          });
        } else {
          await upsertSubscriptionForOrganization({
            organizationId,
            stripeCustomerId,
            status: "trial",
          });
        }
      }
      break;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const subscription = event.data.object as Stripe.Subscription;
      const priceId = subscription.items.data[0]?.price?.id ?? null;

      await syncTrustSubscriptionFromStripeSubscription({
        stripeSubscription: subscription,
        sourceEventType: event.type,
      });

      const synced = await upsertSubscriptionFromStripe({
        stripeCustomerId: typeof subscription.customer === "string" ? subscription.customer : null,
        stripeSubscriptionId: subscription.id,
        stripePriceId: priceId,
        status: subscription.status,
        currentPeriodEndsAt: subscription.items.data[0]?.current_period_end
          ? new Date(subscription.items.data[0].current_period_end * 1000)
          : null,
        cancelAtPeriodEnd: subscription.cancel_at_period_end,
      });

      if (synced) {
        await recordAuditEvent({
          organizationId: synced.organizationId,
          entityType: "subscription",
          entityId: synced.id,
          action: `stripe.${event.type}`,
          metadata: {
            tier: synced.tier,
            status: synced.status,
            stripeSubscriptionId: synced.stripeSubscriptionId,
          },
        });
      }
      break;
    }
    case "invoice.finalized":
    case "invoice.sent":
    case "invoice.updated":
    case "invoice.paid":
    case "invoice.voided":
    case "invoice.marked_uncollectible":
    case "invoice.payment_succeeded":
    case "invoice.payment_failed": {
      const invoice = event.data.object as Stripe.Invoice;
      await syncTrustInvoiceFromStripeInvoice({
        stripeInvoice: invoice,
        sourceEventType: event.type,
      });

      const invoiceLike = invoice as Stripe.Invoice & {
        subscription?: string | Stripe.Subscription | null;
        parent?: { subscription_details?: { subscription?: string | Stripe.Subscription | null } | null } | null;
      };
      const rawSubscription =
        invoiceLike.parent?.subscription_details?.subscription ?? invoiceLike.subscription ?? null;
      const subscriptionId =
        typeof rawSubscription === "string" ? rawSubscription : rawSubscription?.id ?? null;

      if (subscriptionId) {
        const subscription = await stripe.subscriptions.retrieve(subscriptionId);
        const priceId = subscription.items.data[0]?.price?.id ?? null;

        await upsertSubscriptionFromStripe({
          stripeCustomerId: typeof subscription.customer === "string" ? subscription.customer : null,
          stripeSubscriptionId: subscription.id,
          stripePriceId: priceId,
          status: subscription.status,
          currentPeriodEndsAt: subscription.items.data[0]?.current_period_end
            ? new Date(subscription.items.data[0].current_period_end * 1000)
            : null,
          cancelAtPeriodEnd: subscription.cancel_at_period_end,
        });
        await syncTrustSubscriptionFromStripeSubscription({
          stripeSubscription: subscription,
          sourceEventType: event.type,
        });
      }
      break;
    }
  }

  return event;
}

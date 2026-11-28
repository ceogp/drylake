import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  env: {
    AI_PROVIDER: "openai",
    OPENAI_MODEL: "gpt-6.2-sol",
    OPENAI_FREE_MODEL: "gpt-6.2-sol",
    ANTHROPIC_MODEL: "claude-sonnet-5-5",
    ANTHROPIC_FREE_MODEL: "claude-haiku-5-5",
  },
  getEntitlementsForOrganization: vi.fn(),
  findOrganization: vi.fn(),
}));

vi.mock("@/lib/env", () => ({
  env: mocks.env,
}));

vi.mock("@/lib/services/entitlements", () => ({
  getEntitlementsForOrganization: mocks.getEntitlementsForOrganization,
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    organization: {
      findUnique: mocks.findOrganization,
    },
  },
}));

import { PaidMembershipRequiredError, resolveRunbookPlanningAccess } from "@/lib/services/runbook-planning-access";

beforeEach(() => {
  mocks.env.AI_PROVIDER = "openai";
  mocks.getEntitlementsForOrganization.mockReset();
  mocks.findOrganization.mockReset();

  mocks.getEntitlementsForOrganization.mockResolvedValue({
    subscription: { tier: "free" },
    entitlements: { xupra_pro_ai: false },
  });
  mocks.findOrganization.mockResolvedValue({ tier: "free" });
});

describe("resolveRunbookPlanningAccess", () => {
  it("returns foundation when entitlement allows Xupra AI", async () => {
    mocks.getEntitlementsForOrganization.mockResolvedValueOnce({
      subscription: { tier: "free" },
      entitlements: { xupra_pro_ai: true },
    });

    await expect(resolveRunbookPlanningAccess("org-pro")).resolves.toEqual({
      tier: "foundation",
      model: "gpt-6.2-sol",
    });
  });

  it("returns foundation for paid subscription tiers even when entitlement is stale", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    mocks.getEntitlementsForOrganization.mockResolvedValueOnce({
      subscription: { tier: "pro" },
      entitlements: { xupra_pro_ai: false },
    });

    try {
      await expect(resolveRunbookPlanningAccess("org-pro")).resolves.toEqual({
        tier: "foundation",
        model: "gpt-6.2-sol",
      });
      expect(warnSpy).toHaveBeenCalledWith(
        "[runbook-planning-access] enabling foundation model via paid-tier fallback",
        expect.objectContaining({ organizationId: "org-pro", subscriptionTier: "pro" }),
      );
    } finally {
      warnSpy.mockRestore();
    }
  });

  it("returns foundation for paid organization tiers even when subscription is free", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    mocks.findOrganization.mockResolvedValueOnce({ tier: "enterprise" });

    try {
      await expect(resolveRunbookPlanningAccess("org-enterprise")).resolves.toEqual({
        tier: "foundation",
        model: "gpt-6.2-sol",
      });
      expect(warnSpy).toHaveBeenCalledWith(
        "[runbook-planning-access] enabling foundation model via paid-tier fallback",
        expect.objectContaining({ organizationId: "org-enterprise", organizationTier: "enterprise" }),
      );
    } finally {
      warnSpy.mockRestore();
    }
  });

  it("rejects free organizations without entitlement", async () => {
    await expect(resolveRunbookPlanningAccess("org-free")).rejects.toBeInstanceOf(PaidMembershipRequiredError);
  });

  it("uses Sonnet 5.5 for paid planning when Anthropic is active", async () => {
    mocks.env.AI_PROVIDER = "anthropic";

    await expect(resolveRunbookPlanningAccess("org-free")).rejects.toBeInstanceOf(PaidMembershipRequiredError);

    mocks.getEntitlementsForOrganization.mockResolvedValueOnce({
      subscription: { tier: "pro" },
      entitlements: { xupra_pro_ai: true },
    });

    await expect(resolveRunbookPlanningAccess("org-pro")).resolves.toEqual({
      tier: "foundation",
      model: "claude-sonnet-5-5",
    });
  });
});

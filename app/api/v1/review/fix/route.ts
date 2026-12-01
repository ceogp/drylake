import { forbidden, fromZodError, internalError, ok, unauthorized } from "@/lib/api/http";
import { recordAuditEvent } from "@/lib/services/audit";
import { codeReviewFixInputSchema, generateCodeReviewFix } from "@/lib/services/code-review-fix";
import { recordExtensionUsageEventBestEffort } from "@/lib/services/extension-usage-events";
import { resolveGuardFixAccess } from "@/lib/services/guard-fix-access";
import {
  getRequestOrganizationContext,
  INVALID_EXTENSION_TOKEN_ERROR,
  REQUEST_AUTHENTICATION_REQUIRED_ERROR,
} from "@/lib/services/request-organization";
import { getEntitlementsForOrganization } from "@/lib/services/entitlements";
import { securityPlanForTier } from "@/lib/services/security-plan";

export const dynamic = "force-dynamic";

/** Pro/Enterprise: DryLake AI rewrites a redacted code window to fix one finding. */
export async function POST(request: Request) {
  try {
    const context = await getRequestOrganizationContext(request);
    const body = await request.json().catch(() => ({}));
    const parsed = codeReviewFixInputSchema.safeParse(body);
    if (!parsed.success) {
      return fromZodError(parsed.error);
    }

    const access = await resolveGuardFixAccess(context.organizationId);
    if (!access.paid) {
      return forbidden("Fix with DryLake AI is part of Pro ($10/month). On Free, use 'Fix with my AI' to send the prompt to your own assistant.");
    }

    const input = parsed.data;
    const fix = await generateCodeReviewFix(input, { model: access.model });

    await recordExtensionUsageEventBestEffort({
      organizationId: context.organizationId,
      actorUserId: context.userId,
      event: {
        eventName: "review_fix_ai_generated",
        actionType: "review_fix_ai",
        metadata: {
          ruleId: input.finding.ruleId,
          severity: input.finding.severity,
          tab: input.finding.tab,
          language: input.file.language,
          lines: input.window.endLine - input.window.startLine + 1,
          confidence: fix.confidence,
          model: access.model,
          sourceClient: input.sourceClient ?? null,
        },
      },
    });

    const { resolved } = await getEntitlementsForOrganization(context.organizationId);
    if (securityPlanForTier(resolved.plan) === "enterprise") {
      await recordAuditEvent({
        organizationId: context.organizationId,
        actorUserId: context.userId,
        entityType: "security",
        entityId: input.finding.ruleId,
        action: "finding.ai_fix_generated",
        metadata: { severity: input.finding.severity, tab: input.finding.tab, file: input.file.path, confidence: fix.confidence },
      }).catch(() => undefined);
    }

    return ok({ fix, model: access.model });
  } catch (error) {
    if (error instanceof Error && error.message === REQUEST_AUTHENTICATION_REQUIRED_ERROR) {
      return unauthorized("Sign in to DryLake to use AI fixes.");
    }
    if (error instanceof Error && error.message === INVALID_EXTENSION_TOKEN_ERROR) {
      return unauthorized("Your DryLake session expired. Sign in again.");
    }
    console.error(error);
    return internalError("DryLake AI could not generate a fix. Try again, or use 'Fix with my AI'.");
  }
}

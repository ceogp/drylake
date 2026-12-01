import { forbidden, fromZodError, internalError, ok, unauthorized } from "@/lib/api/http";
import { prisma } from "@/lib/prisma";
import {
  getRequestOrganizationContext,
  INVALID_EXTENSION_TOKEN_ERROR,
  REQUEST_AUTHENTICATION_REQUIRED_ERROR,
} from "@/lib/services/request-organization";
import {
  listSecurityAuditEvents,
  organizationHasAuditLog,
  recordSecurityAuditBatch,
  securityAuditBatchSchema,
  securityAuditCsv,
} from "@/lib/services/security-audit";

export const dynamic = "force-dynamic";

const ENTERPRISE_ONLY = "The security audit log is part of DryLake Enterprise ($40/month).";

function authError(error: unknown) {
  if (error instanceof Error && error.message === REQUEST_AUTHENTICATION_REQUIRED_ERROR) return unauthorized();
  if (error instanceof Error && error.message === INVALID_EXTENSION_TOKEN_ERROR) return unauthorized("Your DryLake session expired. Sign in again.");
  return null;
}

/** Extension → audit trail. Events carry rule ids, counts and names only; never code or secret values. */
export async function POST(request: Request) {
  try {
    const context = await getRequestOrganizationContext(request);
    const body = await request.json().catch(() => ({}));
    const parsed = securityAuditBatchSchema.safeParse(body);
    if (!parsed.success) return fromZodError(parsed.error);
    if (!(await organizationHasAuditLog(context.organizationId))) return forbidden(ENTERPRISE_ONLY);
    const recorded = await recordSecurityAuditBatch(context.organizationId, context.userId, parsed.data);
    return ok({ recorded });
  } catch (error) {
    const auth = authError(error);
    if (auth) return auth;
    console.error(error);
    return internalError("Failed to record security audit events");
  }
}

/** Owners/admins: list or export the trail. ?format=csv|json&days=30&limit=500&action=... */
export async function GET(request: Request) {
  try {
    const context = await getRequestOrganizationContext(request);
    const membership = await prisma.organizationMembership.findFirst({
      where: { organizationId: context.organizationId, userId: context.userId },
      select: { role: true },
    });
    if (!membership || !["owner", "admin"].includes(membership.role)) return forbidden("Only organization owners and admins can read the audit log.");
    if (!(await organizationHasAuditLog(context.organizationId))) return forbidden(ENTERPRISE_ONLY);

    const url = new URL(request.url);
    const days = Number(url.searchParams.get("days") ?? 30) || 30;
    const limit = Number(url.searchParams.get("limit") ?? 500) || 500;
    const action = url.searchParams.get("action")?.trim() || undefined;
    const rows = await listSecurityAuditEvents(context.organizationId, { days, limit, action });

    const format = url.searchParams.get("format");
    if (format === "csv") {
      return new Response(securityAuditCsv(rows), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="drylake-audit-${new Date().toISOString().slice(0, 10)}.csv"`,
          "Cache-Control": "no-store",
        },
      });
    }
    if (format === "json") {
      return new Response(JSON.stringify({ events: rows }, null, 2), {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="drylake-audit-${new Date().toISOString().slice(0, 10)}.json"`,
          "Cache-Control": "no-store",
        },
      });
    }
    return ok({ events: rows });
  } catch (error) {
    const auth = authError(error);
    if (auth) return auth;
    console.error(error);
    return internalError("Failed to load the security audit log");
  }
}

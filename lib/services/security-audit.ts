import type { Prisma } from "@prisma/client";
import { z } from "zod";

import { prisma } from "@/lib/prisma";
import { getEntitlementsForOrganization } from "@/lib/services/entitlements";
import { securityPlanForTier } from "@/lib/services/security-plan";

const ACTIONS = [
  "scan.completed",
  "finding.fix_requested",
  "finding.fixed",
  "finding.ignored",
  "finding.ai_fix_generated",
  "mcp.tools_inspected",
  "mcp.tools_approved",
  "mcp.tool_changed",
  "secret.sealed",
  "agent.audit_run",
  "firewall.enabled",
  "firewall.blocked",
  "firewall.hijack_detected",
  "vibe.checked",
  "quantum.checked",
] as const;

const metaValue = z.union([z.string().max(500), z.number(), z.boolean(), z.null()]);

export const securityAuditBatchSchema = z.object({
  events: z.array(z.object({
    action: z.enum(ACTIONS),
    entityId: z.string().trim().min(1).max(200),
    occurredAt: z.string().datetime().optional(),
    metadata: z.record(z.string().max(60), metaValue).refine((m) => Object.keys(m).length <= 30, "Too many metadata fields").default({}),
  })).min(1).max(100),
}).strict();

export async function organizationHasAuditLog(organizationId: string) {
  const { resolved } = await getEntitlementsForOrganization(organizationId);
  return securityPlanForTier(resolved.plan) === "enterprise";
}

export async function recordSecurityAuditBatch(organizationId: string, actorUserId: string, batch: z.infer<typeof securityAuditBatchSchema>) {
  await prisma.auditEvent.createMany({
    data: batch.events.map((e) => ({
      organizationId,
      actorUserId,
      entityType: "security",
      entityId: e.entityId,
      action: e.action,
      metadataJson: { ...e.metadata, occurredAt: e.occurredAt ?? new Date().toISOString() } as Prisma.InputJsonValue,
    })),
  });
  return batch.events.length;
}

export type SecurityAuditRow = {
  id: string;
  createdAt: string;
  actor: string | null;
  action: string;
  entityId: string;
  metadata: Record<string, unknown>;
};

export async function listSecurityAuditEvents(organizationId: string, options: { days?: number; limit?: number; action?: string } = {}): Promise<SecurityAuditRow[]> {
  const since = new Date(Date.now() - Math.min(365, Math.max(1, options.days ?? 30)) * 864e5);
  const rows = await prisma.auditEvent.findMany({
    where: {
      organizationId,
      entityType: "security",
      createdAt: { gte: since },
      ...(options.action ? { action: options.action } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: Math.min(10_000, Math.max(1, options.limit ?? 500)),
    include: { actorUser: { select: { email: true } } },
  });
  return rows.map((r) => ({
    id: r.id,
    createdAt: r.createdAt.toISOString(),
    actor: r.actorUser?.email ?? null,
    action: r.action,
    entityId: r.entityId,
    metadata: (r.metadataJson as Record<string, unknown> | null) ?? {},
  }));
}

function csvCell(value: unknown) {
  const s = value === null || value === undefined ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
  // Neutralise spreadsheet formula injection.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function securityAuditCsv(rows: SecurityAuditRow[]) {
  const metaKeys = [...new Set(rows.flatMap((r) => Object.keys(r.metadata)))].sort();
  const header = ["time", "actor", "action", "entity", ...metaKeys];
  const lines = rows.map((r) => [r.createdAt, r.actor, r.action, r.entityId, ...metaKeys.map((k) => r.metadata[k])].map(csvCell).join(","));
  return [header.map(csvCell).join(","), ...lines].join("\r\n");
}

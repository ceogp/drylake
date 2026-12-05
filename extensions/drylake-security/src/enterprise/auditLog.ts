import { createHash } from "node:crypto";
import * as vscode from "vscode";

import type { AccountService } from "../core/account";

export type AuditAction =
  | "scan.completed"
  | "finding.fix_requested"
  | "finding.fixed"
  | "finding.ignored"
  | "mcp.tools_inspected"
  | "mcp.tools_approved"
  | "mcp.tool_changed"
  | "secret.sealed"
  | "agent.audit_run"
  | "firewall.enabled"
  | "firewall.blocked"
  | "firewall.hijack_detected"
  | "vibe.checked"
  | "quantum.checked";

type Event = { action: AuditAction; entityId: string; occurredAt: string; metadata: Record<string, string | number | boolean | null> };

/**
 * Enterprise audit trail. Sends who did what, when, and to which rule/server — never code,
 * file contents, or secret values. Only active on the Enterprise plan with the setting on.
 */
export class AuditLog implements vscode.Disposable {
  private queue: Event[] = [];
  private timer?: ReturnType<typeof setInterval>;
  private readonly workspaceHash: string;

  constructor(private readonly account: AccountService) {
    const folder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? "no-workspace";
    this.workspaceHash = createHash("sha256").update(folder).digest("hex").slice(0, 16);
    this.timer = setInterval(() => void this.flush(), 15_000);
  }

  get enabled() {
    return this.account.plan === "enterprise" && vscode.workspace.getConfiguration("drylake").get<boolean>("enterprise.auditLog", true);
  }

  record(action: AuditAction, entityId: string, metadata: Event["metadata"] = {}) {
    if (!this.enabled) return;
    this.queue.push({
      action,
      entityId: entityId.slice(0, 200),
      occurredAt: new Date().toISOString(),
      metadata: { ...metadata, workspaceHash: this.workspaceHash, editor: this.account.editor(), extensionVersion: "1.2.1" },
    });
    if (this.queue.length >= 25) void this.flush();
  }

  async flush() {
    if (!this.queue.length || !this.enabled) return;
    const batch = this.queue.splice(0, 50);
    try {
      await this.account.api.request("POST", "/api/v1/security/audit", { events: batch });
    } catch {
      // Keep at most 500 events while offline.
      this.queue = [...batch, ...this.queue].slice(-500);
    }
  }

  dispose() {
    if (this.timer) clearInterval(this.timer);
    void this.flush();
  }
}

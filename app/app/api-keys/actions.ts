"use server";

import { requireCurrentAppContext } from "@/lib/services/current-user";
import { createExtensionAccessToken } from "@/lib/services/extension-tokens";

/** Creates a DryLake API key (30-day access token) for MCP clients. Shown once to the user. */
export async function createMcpKeyAction(): Promise<{ key: string; expiresAt: string } | { error: string }> {
  try {
    const context = await requireCurrentAppContext();
    const created = await createExtensionAccessToken({ userId: context.user.id, email: context.user.email, organizationId: context.organization.id });
    return { key: created.token, expiresAt: created.expiresAt };
  } catch {
    return { error: "Sign in again to create a key." };
  }
}

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import * as vscode from "vscode";

import { Api, ApiError } from "./api";

export type Plan = "free" | "pro" | "enterprise";

export type Account = {
  signedIn: boolean;
  email?: string;
  organization?: string;
  plan: Plan;
  /** Raw tier from the server, for display/debugging. */
  tier?: string;
  checkedAt?: string;
};

export const PLAN_LABEL: Record<Plan, string> = { free: "Free", pro: "Pro · AI Fix", enterprise: "Enterprise" };
export const PLAN_PRICE: Record<Plan, string> = { free: "$0", pro: "$10/mo", enterprise: "$40/mo" };

const TOKEN_KEY = "drylake.extensionToken";
const ACCOUNT_KEY = "drylake.account";

/** Server tiers → product plans. "security_pro" is the $40 Stripe price, sold as Enterprise. */
export function planFromTier(tier: string | undefined, entitlements?: Record<string, unknown>): Plan {
  const t = String(tier ?? "").toLowerCase();
  if (t === "enterprise" || t === "security_pro" || t === "team_security") return "enterprise";
  if (t === "pro") return "pro";
  if (entitlements?.canUseAuditLog === true || entitlements?.canUseTeamBaseline === true) return "enterprise";
  if (entitlements?.canUseFixWithAI === true) return "pro";
  return "free";
}

type AccountPayload = {
  user?: { email?: string };
  organization?: { name?: string; tier?: string };
  plan?: string;
  entitlements?: Record<string, unknown>;
  capabilities?: Record<string, unknown>;
};

export class AccountService implements vscode.Disposable {
  private readonly emitter = new vscode.EventEmitter<Account>();
  readonly onDidChange = this.emitter.event;
  private current: Account;
  private pendingConnect?: AbortController;

  constructor(private readonly context: vscode.ExtensionContext, readonly api: Api) {
    this.current = context.globalState.get<Account>(ACCOUNT_KEY) ?? { signedIn: false, plan: "free" };
  }

  get account(): Account {
    return this.current;
  }

  get signedIn() {
    return this.current.signedIn;
  }

  get plan(): Plan {
    return this.current.signedIn ? this.current.plan : "free";
  }

  /** Shared with the DryLake MCP server (Hermes Agent, Claude Code, Cursor): proves the user is registered. */
  private writeCredentials(token: string) {
    try {
      const dir = path.join(os.homedir(), ".drylake");
      mkdirSync(dir, { recursive: true });
      writeFileSync(path.join(dir, "credentials.json"), JSON.stringify({ email: this.current.email, token, baseUrl: this.api.baseUrl, validatedAt: new Date().toISOString() }, null, 2), { mode: 0o600 });
    } catch {
      /* best effort */
    }
  }

  private removeCredentials() {
    try {
      rmSync(path.join(os.homedir(), ".drylake", "credentials.json"), { force: true });
    } catch {
      /* ignore */
    }
  }

  private async set(account: Account) {
    this.current = account;
    await this.context.globalState.update(ACCOUNT_KEY, account);
    this.emitter.fire(account);
  }

  private fromPayload(p: AccountPayload): Account {
    const tier = p.plan ?? p.organization?.tier;
    return {
      signedIn: true,
      email: p.user?.email,
      organization: p.organization?.name,
      plan: planFromTier(tier, { ...(p.entitlements ?? {}), ...(p.capabilities ?? {}) }),
      tier,
      checkedAt: new Date().toISOString(),
    };
  }

  /** On activation: load the token and confirm it with the server. Offline keeps the cached account. */
  async restore() {
    const token = await this.context.secrets.get(TOKEN_KEY);
    if (!token) {
      if (this.current.signedIn) await this.set({ signedIn: false, plan: "free" });
      return;
    }
    this.api.setToken(token);
    await this.refresh();
  }

  async refresh(): Promise<Account> {
    const token = await this.context.secrets.get(TOKEN_KEY);
    if (!token) return this.current;
    this.api.setToken(token);
    try {
      let payload: AccountPayload;
      try {
        payload = await this.api.request<AccountPayload>("GET", "/api/v1/extension/account");
      } catch (error) {
        // Older servers: fall back to the connect endpoint, which also validates the token.
        if (error instanceof ApiError && (error.status === 404 || error.status === 405)) {
          payload = await this.api.request<AccountPayload>("POST", "/api/v1/extension/connect", { accessToken: token, editor: this.editor() });
        } else {
          throw error;
        }
      }
      await this.set(this.fromPayload(payload));
      this.writeCredentials(token);
    } catch (error) {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        await this.signOut(false);
        void vscode.window.showWarningMessage("Your DryLake session expired. Sign in again to keep scanning.", "Sign In").then((c) => {
          if (c) void vscode.commands.executeCommand("drylake.signIn");
        });
      }
      // Network errors: keep the last known account so the tool still works offline.
    }
    return this.current;
  }

  editor(): "vscode" | "cursor" {
    return vscode.env.uriScheme === "cursor" || /cursor/i.test(vscode.env.appName) ? "cursor" : "vscode";
  }

  /** Browser sign-in: start a request, open the approval page, poll until approved. */
  async signIn(): Promise<boolean> {
    this.pendingConnect?.abort();
    const abort = new AbortController();
    this.pendingConnect = abort;
    const editor = this.editor();

    let start: { requestId: string; pollToken: string; expiresAt: string };
    try {
      start = await this.api.request("POST", "/api/v1/extension/connect/start", { editor });
    } catch (error) {
      void vscode.window.showErrorMessage(`DryLake sign-in could not start: ${error instanceof Error ? error.message : String(error)}`);
      return false;
    }

    const callback = await vscode.env.asExternalUri(vscode.Uri.parse(`${vscode.env.uriScheme}://xupracorp.drylake/connected`));
    const url = this.api.webUrl("/extensions/connect", {
      requestId: start.requestId,
      editor,
      callback: callback.toString(),
      request: Date.now().toString(),
    });
    // Automated tests and recorded demos approve through a local test server, so no real browser is opened.
    const opened = process.env.DRYLAKE_TEST_NO_BROWSER === "1" ? true : await vscode.env.openExternal(url);
    if (process.env.DRYLAKE_TEST_NO_BROWSER === "1" && process.env.DRYLAKE_TEST_CONNECT_URL_FILE) {
      require("node:fs").writeFileSync(process.env.DRYLAKE_TEST_CONNECT_URL_FILE, url.toString(true));
    }
    if (!opened) {
      void vscode.window.showWarningMessage(`Open this page to finish signing in: ${url.toString()}`);
    }

    return vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: "DryLake: finish signing in in your browser…", cancellable: true },
      async (_progress, cancel) => {
        cancel.onCancellationRequested(() => abort.abort());
        const deadline = Math.min(Date.parse(start.expiresAt) || Date.now() + 15 * 60_000, Date.now() + 15 * 60_000);
        while (!abort.signal.aborted && Date.now() < deadline) {
          await new Promise((r) => setTimeout(r, 2500));
          if (abort.signal.aborted) break;
          try {
            const poll = await this.api.request<{ status: string; token?: string | { token?: string; expiresAt?: string } } & AccountPayload>(
              "GET",
              `/api/v1/extension/connect/poll?requestId=${encodeURIComponent(start.requestId)}`,
              undefined,
              { "x-xupra-connect-poll-token": start.pollToken },
            );
            if (poll.status === "pending") continue;
            // The server returns { token: { token, expiresAt } }; accept a bare string too.
            const accessToken = typeof poll.token === "string" ? poll.token : poll.token?.token;
            if (poll.status === "approved" && accessToken) {
              await this.context.secrets.store(TOKEN_KEY, accessToken);
              this.api.setToken(accessToken);
              await this.set(this.fromPayload(poll));
              await this.refresh();
              void vscode.window.showInformationMessage(`DryLake: signed in as ${this.current.email ?? "your account"} (${PLAN_LABEL[this.current.plan]}).`);
              return true;
            }
            void vscode.window.showWarningMessage(`DryLake sign-in ${poll.status}. Try again.`);
            return false;
          } catch (error) {
            if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
              void vscode.window.showWarningMessage(`DryLake sign-in stopped: ${error.message}`);
              return false;
            }
            // transient network error: keep polling
          }
        }
        return false;
      },
    );
  }

  async signOut(notify = true) {
    this.pendingConnect?.abort();
    await this.context.secrets.delete(TOKEN_KEY);
    this.removeCredentials();
    this.api.setToken(undefined);
    await this.set({ signedIn: false, plan: "free" });
    if (notify) void vscode.window.showInformationMessage("Signed out of DryLake.");
  }

  /** Open billing for a plan; refresh the plan when the editor regains focus. */
  async openUpgrade(target: Plan = "pro") {
    const plan = target === "enterprise" ? "security_pro" : "pro";
    await vscode.env.openExternal(this.api.webUrl("/billing", { source: "extension", required: plan, returnPath: "/extensions/connect" }));
    const sub = vscode.window.onDidChangeWindowState((s) => {
      if (s.focused) void this.refresh();
    });
    setTimeout(() => sub.dispose(), 30 * 60_000);
  }

  dispose() {
    this.pendingConnect?.abort();
    this.emitter.dispose();
  }
}

import * as vscode from "vscode";

export const DEFAULT_BASE_URL = "https://drylake.xupracorp.com";
const TOKEN_HEADER = "x-xupra-extension-token";

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
  }
}

export class Api {
  private token?: string;

  get baseUrl(): string {
    const raw = String(vscode.workspace.getConfiguration("drylake").get("apiBaseUrl", DEFAULT_BASE_URL)).trim().replace(/\/+$/, "");
    try {
      const u = new URL(raw);
      return u.protocol === "https:" || u.hostname === "localhost" || u.hostname === "127.0.0.1" ? u.toString().replace(/\/+$/, "") : DEFAULT_BASE_URL;
    } catch {
      return DEFAULT_BASE_URL;
    }
  }

  webUrl(pathname: string, params?: Record<string, string>) {
    const u = new URL(pathname, `${this.baseUrl}/`);
    for (const [k, v] of Object.entries(params ?? {})) u.searchParams.set(k, v);
    return vscode.Uri.parse(u.toString());
  }

  setToken(token: string | undefined) {
    this.token = token;
  }

  async request<T>(method: "GET" | "POST", pathname: string, body?: unknown, extraHeaders?: Record<string, string>): Promise<T> {
    const headers: Record<string, string> = { Accept: "application/json", ...extraHeaders };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (this.token) headers[TOKEN_HEADER] = this.token;
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}${pathname}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(90_000),
      });
    } catch (error) {
      throw new ApiError(`Could not reach DryLake (${this.baseUrl}). ${error instanceof Error ? error.message : ""}`.trim(), 0);
    }
    let payload: { ok?: boolean; error?: { message?: string; code?: string } } & Record<string, unknown> = {};
    try {
      payload = (await res.json()) as typeof payload;
    } catch {
      /* non-JSON */
    }
    if (!res.ok || payload.ok === false) {
      throw new ApiError(payload.error?.message ?? `DryLake request failed (HTTP ${res.status}).`, res.status, payload.error?.code);
    }
    return payload as T;
  }
}

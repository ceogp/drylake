import https from "node:https";
import tls from "node:tls";
import * as vscode from "vscode";

export const DEFAULT_BASE_URL = "https://drylake.xupracorp.com";
const TOKEN_HEADER = "x-xupra-extension-token";

/**
 * Hybrid post-quantum TLS key exchange: ML-KEM-768 (NIST FIPS 203) combined with X25519, falling back to X25519.
 * VS Code's runtime supports it but does not offer it by default, so we ask for it explicitly.
 */
export const PQ_GROUPS = "X25519MLKEM768:X25519";
let pqUnsupported = false;

/** A direct post-quantum socket would skip the user's proxy, so use VS Code's normal networking when one is set. */
function proxyConfigured() {
  const setting = vscode.workspace.getConfiguration("http").get<string>("proxy");
  return Boolean(setting || process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy);
}

type RawResponse = { status: number; text: string; keyExchange?: string };

function pqRequest(url: string, method: string, headers: Record<string, string>, body: string | undefined, timeoutMs: number): Promise<RawResponse> {
  const u = new URL(url);
  return new Promise((resolve, reject) => {
    const req = https.request(url, {
      method,
      headers: { ...headers, ...(body !== undefined ? { "Content-Length": String(Buffer.byteLength(body)) } : {}) },
      // VS Code's proxy support replaces https agents in the extension host, which drops ecdhCurve.
      // Opening the TLS socket ourselves keeps the post-quantum key exchange. Users behind a proxy fall back below.
      agent: false,
      createConnection: () => tls.connect({ host: u.hostname, port: Number(u.port || 443), servername: u.hostname, ecdhCurve: PQ_GROUPS, ALPNProtocols: ["http/1.1"] }),
      ecdhCurve: PQ_GROUPS,
      timeout: timeoutMs,
    } as https.RequestOptions, (res) => {
      const info = (res.socket as import("node:tls").TLSSocket).getEphemeralKeyInfo?.() as { name?: string } | undefined;
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString("utf8"), keyExchange: info?.name }));
      res.on("error", reject);
    });
    req.on("timeout", () => req.destroy(new Error("timed out")));
    req.on("error", reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
  }
}

export class Api {
  private token?: string;
  /** TLS key exchange used for the last request, e.g. "X25519MLKEM768" (post-quantum hybrid). */
  keyExchange?: string;

  get postQuantum() {
    return /MLKEM|Kyber/i.test(this.keyExchange ?? "");
  }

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
    const url = `${this.baseUrl}${pathname}`;
    const text = body === undefined ? undefined : JSON.stringify(body);
    let raw: RawResponse;
    try {
      raw = url.startsWith("https:") && !pqUnsupported && !proxyConfigured()
        ? await pqRequest(url, method, headers, text, 90_000).catch((error: Error) => {
            // A timeout may mean the server already ran the request, so don't send it twice.
            if (/timed out/i.test(error.message)) throw error;
            // Older runtime without ML-KEM, or a network that blocks direct connections: use normal TLS from now on.
            pqUnsupported = true;
            return this.plainRequest(url, method, headers, text);
          })
        : await this.plainRequest(url, method, headers, text);
    } catch (error) {
      throw new ApiError(`Could not reach DryLake (${this.baseUrl}). ${error instanceof Error ? error.message : ""}`.trim(), 0);
    }
    if (raw.keyExchange) this.keyExchange = raw.keyExchange;
    let payload: { ok?: boolean; error?: { message?: string; code?: string } } & Record<string, unknown> = {};
    try {
      payload = JSON.parse(raw.text) as typeof payload;
    } catch {
      /* non-JSON */
    }
    if (raw.status < 200 || raw.status >= 300 || payload.ok === false) {
      throw new ApiError(payload.error?.message ?? `DryLake request failed (HTTP ${raw.status}).`, raw.status, payload.error?.code);
    }
    return payload as T;
  }

  private async plainRequest(url: string, method: string, headers: Record<string, string>, body: string | undefined): Promise<RawResponse> {
    const res = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(90_000) });
    return { status: res.status, text: await res.text() };
  }
}

// DryLake hosted MCP endpoint: https://drylake.xupracorp.com/api/mcp (MCP Streamable HTTP, stateless JSON responses).
// Auth: "Authorization: Bearer <DryLake API key>" (create one at /app/api-keys) or the extension token header.
import { prisma } from "@/lib/prisma";
import { EXTENSION_TOKEN_HEADER, verifyExtensionAccessToken } from "@/lib/services/extension-tokens";
import { MCP_SERVER_INFO, MCP_TOOLS, callMcpTool } from "@/lib/services/remote-mcp";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

type RpcRequest = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };
const PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];

function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...extra } });
}

async function authenticate(request: Request) {
  const bearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  const token = bearer || request.headers.get(EXTENSION_TOKEN_HEADER)?.trim();
  if (!token) return null;
  const session = await verifyExtensionAccessToken(token);
  if (!session) return null;
  const membership = await prisma.organizationMembership.findFirst({ where: { userId: session.userId, organizationId: session.organizationId }, select: { userId: true, organizationId: true } });
  return membership ? { userId: membership.userId, organizationId: membership.organizationId } : null;
}

const UNAUTHORIZED = json(
  { jsonrpc: "2.0", id: null, error: { code: -32001, message: "DryLake API key required. Create a free account and a key at https://drylake.xupracorp.com/app/api-keys, then send it as 'Authorization: Bearer <key>'." } },
  401,
  { "WWW-Authenticate": 'Bearer realm="drylake", error="invalid_token"' },
);

async function handle(msg: RpcRequest, ctx: { userId: string; organizationId: string }) {
  const id = msg.id ?? null;
  switch (msg.method) {
    case "initialize": {
      const requested = String(msg.params?.protocolVersion ?? "");
      return { jsonrpc: "2.0", id, result: { protocolVersion: PROTOCOL_VERSIONS.includes(requested) ? requested : PROTOCOL_VERSIONS[0], capabilities: { tools: { listChanged: false } }, serverInfo: MCP_SERVER_INFO, instructions: "Use drylake_check_code on code before writing it, drylake_check_agent_config on MCP/agent config files, and drylake_fix_code (Pro) to get a fixed version." } };
    }
    case "ping":
      return { jsonrpc: "2.0", id, result: {} };
    case "tools/list":
      return { jsonrpc: "2.0", id, result: { tools: MCP_TOOLS } };
    case "tools/call": {
      const name = String(msg.params?.name ?? "");
      const args = (msg.params?.arguments as Record<string, unknown>) ?? {};
      try {
        const r = await callMcpTool(ctx, name, args);
        return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: r.text }], isError: Boolean(r.isError) } };
      } catch (error) {
        console.error(error);
        return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: "DryLake could not complete this tool call. Try again." }], isError: true } };
      }
    }
    default:
      return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${msg.method}` } };
  }
}

export async function POST(request: Request) {
  let body: RpcRequest | RpcRequest[];
  try {
    body = (await request.json()) as RpcRequest | RpcRequest[];
  } catch {
    return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400);
  }
  const ctx = await authenticate(request);
  if (!ctx) return UNAUTHORIZED;
  const batch = Array.isArray(body) ? body : [body];
  const requests = batch.filter((m) => m && m.id !== undefined && m.id !== null);
  if (!requests.length) return new Response(null, { status: 202 }); // notifications only
  const replies = await Promise.all(requests.map((m) => handle(m, ctx)));
  return json(Array.isArray(body) ? replies : replies[0]);
}

export async function GET() {
  // No server-initiated stream: this server answers every request with a single JSON response.
  return json({ name: MCP_SERVER_INFO.name, version: MCP_SERVER_INFO.version, transport: "streamable-http", docs: "https://drylake.xupracorp.com/mcp" }, 405, { Allow: "POST" });
}

export async function DELETE() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}

// Proves to the official MCP Registry (registry.modelcontextprotocol.io) that Xupra controls xupracorp.com,
// so DryLake can be published under the com.xupracorp/* namespace. Public key only; the private key never ships.
export const dynamic = "force-static";

export function GET() {
  return new Response("v=MCPv1; k=ed25519; p=MH6WrWnPNHAw4ArECBBFBskYdI8bt9ZJFD57xB2KzJM=", {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=300" },
  });
}

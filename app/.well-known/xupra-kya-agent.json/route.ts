export function GET() {
  return Response.json({
    name: "Xupra KYA Registry MCP Verification Server",
    issuer: "Xupra KYA Registry",
    version: "xupra-kya-agent-card-v1",
    did: "did:web:xupracorp.com:agents:kya-registry-mcp",
    endpointUrl: "https://xupracorp.com/api/kya-registry/v1/mcp",
    transport: "streamable_http",
    tools: [
      "kya_prepare_handshake",
      "kya_verify_handshake",
      "kya_evaluate_policy",
    ],
    certificateLookup: "https://xupracorp.com/api/kya-registry/v1/certificates/{certificateId}",
    issuerMetadata: "https://xupracorp.com/.well-known/kya-registry.json",
  }, {
    headers: {
      "Cache-Control": "public, max-age=300",
    },
  });
}

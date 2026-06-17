# KYA MCP Registry Metadata

Status: draft ready for publication
Date: 2026-06-17

## Purpose

The official MCP Registry is the discovery layer for public MCP servers. Xupra KYA is the commercial trust layer that can sit beside that discovery record.

When a company publishes an MCP server to the official registry, it can include a small Xupra KYA pointer in publisher-provided metadata. That pointer lets other agents find the hosted certificate, certificate API, agent card, and trust handshake endpoint before calling or transacting with the server.

Official registry notes:

- The official registry hosts server metadata and points to packages or remote server URLs.
- The official registry focuses on namespace authentication and metadata hosting.
- Publisher-provided custom metadata is preserved under `_meta.io.modelcontextprotocol.registry/publisher-provided`, with a 4096-byte JSON size limit.

References:

- https://modelcontextprotocol.io/registry/about
- https://modelcontextprotocol.io/registry/faq
- https://modelcontextprotocol.io/registry/quickstart

## Publisher Metadata Snippet

This is the snippet Xupra-certified MCP sellers can add to their official `server.json` metadata once they have an active certificate.

```json
{
  "_meta": {
    "io.modelcontextprotocol.registry/publisher-provided": {
      "com.xupracorp.kya": {
        "certificateId": "XMKS-KYA-2026-000001",
        "status": "active",
        "kyaLevel": "KYA-L2",
        "riskClass": "MCP-R1",
        "certificateUrl": "https://xupracorp.com/kya-registry/certificates/XMKS-KYA-2026-000001",
        "certificateApiUrl": "https://xupracorp.com/api/kya-registry/v1/certificates/XMKS-KYA-2026-000001",
        "issuerMetadataUrl": "https://xupracorp.com/.well-known/kya-registry.json",
        "mcpVerificationUrl": "https://xupracorp.com/api/kya-registry/v1/mcp",
        "agentCardUrl": "https://xupracorp.com/.well-known/xupra-kya-agent.json",
        "paymentReady": true,
        "supportedPaymentRails": [
          "stripe",
          "x402",
          "crypto",
          "invoice",
          "manual_contract"
        ],
        "blockchainAnchor": {
          "chain": "polygon",
          "status": "ready"
        }
      }
    }
  }
}
```

## Xupra KYA MCP Server Draft

Publishing Xupra's own KYA verification MCP server to the official registry still requires the final package or remote-server publication step and namespace authentication. The intended registry metadata shape is:

```json
{
  "$schema": "https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json",
  "name": "com.xupracorp/kya-registry",
  "description": "Xupra KYA verification server for hosted Know Your Agent certificates, policy checks, and MCP trust handshakes.",
  "repository": {
    "url": "https://github.com/ceogp/drylake",
    "source": "github"
  },
  "version": "0.1.0",
  "remotes": [
    {
      "type": "streamable-http",
      "url": "https://xupracorp.com/api/kya-registry/v1/mcp"
    }
  ],
  "_meta": {
    "io.modelcontextprotocol.registry/publisher-provided": {
      "com.xupracorp.kya": {
        "issuer": "did:web:xupracorp.com",
        "product": "Xupra KYA Registry",
        "certificateLookup": "https://xupracorp.com/api/kya-registry/v1/certificates/{certificateId}",
        "issuerMetadataUrl": "https://xupracorp.com/.well-known/kya-registry.json",
        "handshakeTools": [
          "kya_prepare_handshake",
          "kya_verify_handshake",
          "kya_evaluate_policy"
        ],
        "standard": "Xupra KYA Agent Transaction Standard v0.1"
      }
    }
  }
}
```

Before publishing, validate the remote-server shape against the current official schema with `mcp-publisher init` or the registry schema because the MCP Registry is still marked preview by the official documentation.

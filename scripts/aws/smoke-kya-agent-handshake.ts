import { sign as signPayload, createPrivateKey } from "node:crypto";

import { GetSecretValueCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const region = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || "ap-northeast-1";
const secretPrefix = process.env.AWS_SECRETS_PREFIX || "xupra-drylake";
const privateKeySecretId = `${secretPrefix}/kya-demo-agent-ed25519-private-key-pem`;
const mcpUrl = process.env.KYA_MCP_URL || "https://xupracorp.com/api/kya-registry/v1/mcp";

async function readPrivateKeyPem() {
  const secrets = new SecretsManagerClient({ region });
  const result = await secrets.send(new GetSecretValueCommand({ SecretId: privateKeySecretId }));
  const value = result.SecretString?.trim();

  if (!value) {
    throw new Error(`Missing demo operational private key secret: ${privateKeySecretId}`);
  }

  return value;
}

async function main() {
  const certificateId = process.argv[2]?.trim();

  if (!certificateId) {
    throw new Error("Usage: npm run aws:smoke-kya-handshake -- <CERTIFICATE_ID>");
  }

  const privateKey = createPrivateKey(await readPrivateKeyPem());
  const transport = new StreamableHTTPClientTransport(new URL(mcpUrl));
  const client = new Client({
    name: "xupra-kya-agent-smoke",
    version: "0.1.0",
  }, {
    capabilities: {},
  });

  await client.connect(transport);

  try {
    const prepared = await client.callTool({
      name: "kya_prepare_handshake",
      arguments: {
        certificateId,
        requester: "xupra-live-agent-smoke",
        audience: "agent-to-agent-demo",
        transactionId: `demo-${Date.now()}`,
        transactionType: "agent_message",
      },
    });
    const structured = prepared.structuredContent as {
      challenge?: Record<string, unknown>;
      challengeText?: string;
      error?: string;
    };

    if (!structured.challenge || !structured.challengeText) {
      throw new Error(structured.error ?? "MCP did not return a handshake challenge.");
    }

    const signature = signPayload(null, Buffer.from(structured.challengeText, "utf8"), privateKey).toString("base64url");
    const verified = await client.callTool({
      name: "kya_verify_handshake",
      arguments: {
        challenge: structured.challenge,
        signature,
        signatureAlgorithm: "EdDSA",
      },
    });

    console.log(JSON.stringify({
      certificateId,
      mcpUrl,
      challenge: structured.challenge,
      verification: verified.structuredContent,
    }, null, 2));
  } finally {
    await client.close().catch(() => null);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

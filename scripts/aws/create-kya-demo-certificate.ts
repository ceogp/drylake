import { generateKeyPairSync } from "node:crypto";

import { CreateSecretCommand, GetSecretValueCommand, PutSecretValueCommand } from "@aws-sdk/client-secrets-manager";
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

import {
  createRegistryCase,
  issueHostedAgentCertificate,
  recordRegistryEvent,
  recordRegistryTestRun,
} from "@/KYAregistry/services/operator";
import { prisma } from "@/lib/prisma";
import { getSecretsManagerClient } from "@/lib/aws/clients";
import { env } from "@/lib/env";
import { anchorCertificateOnBlockchain, isBlockchainAnchoringEnabled } from "@/KYAregistry/services/blockchain-anchor";

const privateKeySecretId = `${env.AWS_SECRETS_PREFIX}/kya-demo-agent-ed25519-private-key-pem`;
const endpointUrl = "https://xupracorp.com/api/kya-registry/v1/mcp";
const agentCardUrl = "https://xupracorp.com/.well-known/xupra-kya-agent.json";

async function getSecretString(secretId: string) {
  const client = getSecretsManagerClient();
  if (!client) return "";

  try {
    const result = await client.send(new GetSecretValueCommand({ SecretId: secretId }));
    return result.SecretString ?? "";
  } catch (error) {
    if ((error as { name?: string }).name === "ResourceNotFoundException") {
      return "";
    }
    throw error;
  }
}

async function putSecretString(secretId: string, value: string) {
  const client = getSecretsManagerClient();
  if (!client) {
    throw new Error("AWS Secrets Manager is required to store the demo agent private key.");
  }

  try {
    await client.send(new PutSecretValueCommand({
      SecretId: secretId,
      SecretString: value,
    }));
  } catch (error) {
    if ((error as { name?: string }).name !== "ResourceNotFoundException") {
      throw error;
    }

    await client.send(new CreateSecretCommand({
      Name: secretId,
      SecretString: value,
      Tags: [
        { Key: "Project", Value: "xupra-drylake" },
        { Key: "Purpose", Value: "kya-demo-agent-operational-key" },
      ],
    }));
  }
}

async function ensureDemoAgentKey() {
  const existingPrivateKeyPem = (await getSecretString(privateKeySecretId)).trim();

  if (existingPrivateKeyPem) {
    const { createPrivateKey, createPublicKey } = await import("node:crypto");
    const privateKey = createPrivateKey(existingPrivateKeyPem);
    const publicJwk = privateKey.asymmetricKeyType === "ed25519"
      ? createPublicKey(privateKey).export({ format: "jwk" })
      : null;

    if (!publicJwk) {
      throw new Error(`Stored ${privateKeySecretId} is not an Ed25519 private key.`);
    }

    return {
      privateKeyPem: existingPrivateKeyPem,
      publicJwk,
      reused: true,
    };
  }

  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const privateKeyPem = privateKey.export({ format: "pem", type: "pkcs8" }).toString();
  const publicJwk = publicKey.export({ format: "jwk" });

  await putSecretString(privateKeySecretId, privateKeyPem);

  return {
    privateKeyPem,
    publicJwk,
    reused: false,
  };
}

async function findExistingCertificate() {
  return prisma.trustCertificate.findFirst({
    where: {
      status: "active",
      registryAsset: {
        endpointUrl,
      },
      company: {
        websiteUrl: "https://xupracorp.com",
      },
    },
    orderBy: { issuedAt: "desc" },
  });
}

async function main() {
  const shouldAnchor = process.argv.includes("--anchor");
  const existing = await findExistingCertificate();

  if (existing) {
    console.log(JSON.stringify({
      reused: true,
      certificateId: existing.certificateId,
      publicUrl: existing.publicUrl,
      apiUrl: `https://xupracorp.com/api/kya-registry/v1/certificates/${existing.certificateId}`,
      privateKeySecretId,
    }, null, 2));

    if (shouldAnchor && isBlockchainAnchoringEnabled()) {
      const anchor = await anchorCertificateOnBlockchain(existing.certificateId);
      console.log(JSON.stringify({ anchor }, null, 2));
    }

    return;
  }

  const key = await ensureDemoAgentKey();
  const operationalBinding = {
    method: "jwk",
    publicJwk: key.publicJwk,
    keyId: "xupra-kya-demo-agent-ed25519",
    algorithms: ["EdDSA"],
    did: "did:web:xupracorp.com:agents:kya-registry-mcp",
    agentCardUrl,
    endpointUrl,
  };

  const created = await createRegistryCase({
    companyName: "Xupra K.K.",
    websiteUrl: "https://xupracorp.com",
    country: "JP",
    primaryContactEmail: "registry@xupracorp.com",
    discoveredSource: "internal_self_certificate",
    discoveredUrl: endpointUrl,
    rippleEcosystemScope: "Know Your Agent registry MCP endpoint for agent-to-agent verification.",
    notes: "Internal production demo certificate for Xupra KYA Registry MCP verification.",
    asset: {
      assetType: "mcp_server",
      name: "Xupra KYA Registry MCP Verification Server",
      sourceUrl: endpointUrl,
      endpointUrl,
      agentCardUrl,
      did: operationalBinding.did,
      protocol: "streamable_http",
      description: "Hosted MCP server that exposes KYA certificate lookup, policy evaluation, and agent-to-agent handshake tools.",
      metadata: {
        operationalBinding,
      },
    },
  });

  await prisma.trustCompany.update({
    where: { id: created.company.id },
    data: {
      verifiedDomain: "xupracorp.com",
      status: "verified",
    },
  });

  await prisma.trustRegistryCase.update({
    where: { id: created.case.id },
    data: {
      status: "paid",
      paymentStatus: "paid",
      outreachStatus: "responded",
      interestStatus: "agreed",
      reviewStatus: "passed",
    },
  });

  await recordRegistryEvent({
    registryCaseId: created.case.id,
    eventType: "internal_demo_payment_waiver",
    title: "Internal Xupra demo certificate approved",
    detail: "No external Stripe invoice required for Xupra-owned KYA Registry MCP endpoint.",
    actor: "xupra-operator",
  });

  await recordRegistryTestRun({
    registryCaseId: created.case.id,
    registryAssetId: created.asset?.id,
    provider: "drylake_mcp_agent",
    testType: "agent_to_agent_transaction_check",
    status: "passed",
    recommendation: "Issue certificate for live KYA MCP handshake demo.",
    riskClass: "MCP-R1",
    kyaLevel: "KYA-L2",
    criticalFindings: 0,
    highFindings: 0,
    mediumFindings: 0,
    lowFindings: 0,
    summary: {
      endpointUrl,
      mcpTools: ["kya_prepare_handshake", "kya_verify_handshake", "kya_evaluate_policy"],
      operationalBinding: "ed25519-jwk",
    },
    evidence: {
      internalDemo: true,
      privateKeySecretId,
      publicJwkThumbprintInput: key.publicJwk,
    },
  });

  const issued = await issueHostedAgentCertificate({
    registryCaseId: created.case.id,
    registryAssetId: created.asset?.id,
    riskClass: "MCP-R1",
    kyaLevel: "KYA-L2",
    expiresInDays: 365,
    reviewer: "xupra-operator",
  });

  console.log(JSON.stringify({
    reused: false,
    certificateId: issued.certificate.certificateId,
    publicUrl: issued.certificate.publicUrl,
    apiUrl: `https://xupracorp.com/api/kya-registry/v1/certificates/${issued.certificate.certificateId}`,
    privateKeySecretId,
    operationalKeyReused: key.reused,
  }, null, 2));

  if (shouldAnchor && isBlockchainAnchoringEnabled()) {
    const anchor = await anchorCertificateOnBlockchain(issued.certificate.certificateId);
    console.log(JSON.stringify({ anchor }, null, 2));
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

import { CreateSecretCommand, GetSecretValueCommand, PutSecretValueCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import { Wallet } from "ethers";
import { execFileSync } from "node:child_process";

const secretRegion = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || "ap-northeast-1";
const ambRegion = process.env.AMB_ACCESS_REGION || "us-east-1";
const productionEnvSecretId = process.env.DEPLOY_ENV_SECRET_ID || "xupra-drylake/production/env";
const runtimeSecretPrefix = process.env.AWS_SECRETS_PREFIX || "xupra-drylake";
const walletSecretId = `${runtimeSecretPrefix}/kya-blockchain-anchor-private-key`;
const requestedRpcProvider = process.env.KYA_BLOCKCHAIN_RPC_PROVIDER || "publicnode-polygon";
const requestedRpcUrl = process.env.KYA_BLOCKCHAIN_RPC_URL || "https://polygon-bor-rpc.publicnode.com";

const secrets = new SecretsManagerClient({ region: secretRegion });

function shellAws(args: string[]) {
  return execFileSync("aws", [...args, "--region", ambRegion, "--output", "json"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function parseEnv(raw: string) {
  const entries = new Map<string, string>();

  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const idx = line.indexOf("=");
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim();
    let value = line.slice(idx + 1).trim();
    if ((value.startsWith("'") && value.endsWith("'")) || (value.startsWith('"') && value.endsWith('"'))) {
      value = value.slice(1, -1);
    }
    entries.set(key, value);
  }

  return entries;
}

function shellQuote(value: string) {
  return `'${value.replace(/'/g, `'"'"'`)}'`;
}

function upsertEnv(raw: string, entries: Record<string, string>) {
  let next = raw.endsWith("\n") ? raw : `${raw}\n`;

  for (const [key, value] of Object.entries(entries)) {
    const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const line = `${key}=${shellQuote(value)}`;
    const pattern = new RegExp(`^${escapedKey}=.*$`, "m");
    next = pattern.test(next) ? next.replace(pattern, line) : `${next}${line}\n`;
  }

  return next;
}

async function getSecretString(secretId: string) {
  const result = await secrets.send(new GetSecretValueCommand({ SecretId: secretId }));
  return result.SecretString ?? "";
}

async function putSecretString(secretId: string, value: string) {
  try {
    await secrets.send(new PutSecretValueCommand({
      SecretId: secretId,
      SecretString: value,
    }));
  } catch (error) {
    const name = (error as { name?: string }).name;
    if (name !== "ResourceNotFoundException") {
      throw error;
    }

    await secrets.send(new CreateSecretCommand({
      Name: secretId,
      SecretString: value,
      Tags: [
        { Key: "Project", Value: "xupra-drylake" },
        { Key: "Purpose", Value: "kya-blockchain-anchor-wallet" },
      ],
    }));
  }
}

async function ensureWallet() {
  try {
    const existingPrivateKey = (await getSecretString(walletSecretId)).trim();
    if (existingPrivateKey) {
      return new Wallet(existingPrivateKey);
    }
  } catch (error) {
    if ((error as { name?: string }).name !== "ResourceNotFoundException") {
      throw error;
    }
  }

  const wallet = Wallet.createRandom();
  await putSecretString(walletSecretId, wallet.privateKey);
  return wallet;
}

function ensureAccessorBillingToken() {
  const listOutput = shellAws(["managedblockchain", "list-accessors", "--network-type", "POLYGON_MAINNET"]);
  const list = JSON.parse(listOutput) as {
    Accessors?: Array<{ Id: string; Status?: string; NetworkType?: string }>;
  };
  const existing = list.Accessors?.find((accessor) => accessor.Status === "AVAILABLE" && accessor.NetworkType === "POLYGON_MAINNET");

  if (existing) {
    const details = JSON.parse(shellAws(["managedblockchain", "get-accessor", "--accessor-id", existing.Id])) as {
      Accessor?: { BillingToken?: string; Id?: string };
    };
    const token = details.Accessor?.BillingToken;
    if (token) {
      return {
        accessorId: details.Accessor?.Id ?? existing.Id,
        billingToken: token,
        reused: true,
      };
    }
  }

  const created = JSON.parse(shellAws([
    "managedblockchain",
    "create-accessor",
    "--accessor-type",
    "BILLING_TOKEN",
    "--network-type",
    "POLYGON_MAINNET",
    "--tags",
    "Project=xupra-drylake,Purpose=kya-blockchain-anchor",
  ])) as {
    AccessorId?: string;
    BillingToken?: string;
  };

  if (!created.AccessorId || !created.BillingToken) {
    throw new Error("AWS did not return an AMB Access accessor ID and billing token.");
  }

  return {
    accessorId: created.AccessorId,
    billingToken: created.BillingToken,
    reused: false,
  };
}

async function main() {
  const wallet = await ensureWallet();
  const accessor = requestedRpcProvider === "aws-managed-blockchain-access"
    ? ensureAccessorBillingToken()
    : null;
  const currentEnv = await getSecretString(productionEnvSecretId);
  const parsedEnv = parseEnv(currentEnv);
  const rpcUrl = accessor
    ? `https://mainnet.polygon.managedblockchain.${ambRegion}.amazonaws.com?billingtoken=${accessor.billingToken}`
    : requestedRpcUrl;
  const nextEnv = upsertEnv(currentEnv, {
    XUPRA_KYA_BLOCKCHAIN_ANCHOR_ENABLED: "true",
    XUPRA_KYA_BLOCKCHAIN_RPC_URL: rpcUrl,
    XUPRA_KYA_BLOCKCHAIN_CHAIN: "polygon",
    XUPRA_KYA_BLOCKCHAIN_CHAIN_ID: "137",
    XUPRA_KYA_BLOCKCHAIN_NETWORK: "polygon-mainnet",
    XUPRA_KYA_BLOCKCHAIN_RPC_PROVIDER: requestedRpcProvider,
    XUPRA_KYA_BLOCKCHAIN_ANCHOR_TO_ADDRESS: parsedEnv.get("XUPRA_KYA_BLOCKCHAIN_ANCHOR_TO_ADDRESS") || wallet.address,
    XUPRA_KYA_BLOCKCHAIN_EXPLORER_TX_URL_TEMPLATE: "https://polygonscan.com/tx/{transactionHash}",
    XUPRA_KYA_BLOCKCHAIN_CONFIRMATIONS: "1",
  });

  await putSecretString(productionEnvSecretId, nextEnv);

  console.log(JSON.stringify({
    productionEnvSecretId,
    walletSecretId,
    walletAddress: wallet.address,
    chain: "polygon",
    chainId: 137,
    network: "polygon-mainnet",
    ambRegion,
    accessorId: accessor?.accessorId ?? null,
    accessorReused: accessor?.reused ?? null,
    rpcProvider: requestedRpcProvider,
    nextStep: `Fund ${wallet.address} with a small amount of POL for gas, then redeploy and run npm run aws:anchor-kya-certificate -- <CERTIFICATE_ID> on the production host.`,
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

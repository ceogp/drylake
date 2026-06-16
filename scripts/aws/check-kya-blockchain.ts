import { GetSecretValueCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import { defaultProvider } from "@aws-sdk/credential-provider-node";
import { Sha256 } from "@aws-crypto/sha256-js";
import { SignatureV4 } from "@smithy/signature-v4";
import { formatEther, Wallet } from "ethers";

const region = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || "ap-northeast-1";
const ambRegion = process.env.AMB_ACCESS_REGION || "us-east-1";
const envSecretId = process.env.DEPLOY_ENV_SECRET_ID || "xupra-drylake/production/env";
const runtimeSecretPrefix = process.env.AWS_SECRETS_PREFIX || "xupra-drylake";
const walletSecretId = `${runtimeSecretPrefix}/kya-blockchain-anchor-private-key`;
const secrets = new SecretsManagerClient({ region });

type RpcResult = {
  ok: boolean;
  method: string;
  httpStatus?: number;
  result?: unknown;
  error?: unknown;
};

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

async function readSecretString(secretId: string) {
  const response = await secrets.send(new GetSecretValueCommand({ SecretId: secretId }));
  const value = response.SecretString?.trim();

  if (!value) {
    throw new Error(`Secret ${secretId} is empty or missing.`);
  }

  return value;
}

async function postJsonRpc(url: string, requestBody: string, headers: Record<string, string>) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);

  try {
    const response = await fetch(url, {
      method: "POST",
      headers,
      body: requestBody,
      signal: controller.signal,
    });
    const text = await response.text();
    let responseBody: { result?: unknown; error?: unknown } = {};

    if (text.trim()) {
      try {
        responseBody = JSON.parse(text) as typeof responseBody;
      } catch {
        responseBody = { error: `Non-JSON response body (${text.length} bytes).` };
      }
    }

    return {
      ok: response.ok && !responseBody.error,
      httpStatus: response.status,
      result: responseBody.result,
      error: responseBody.error,
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "RPC request failed.",
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function callConfiguredRpc(rpcUrl: string, method: string, params: unknown[]): Promise<RpcResult> {
  const body = JSON.stringify({
    jsonrpc: "2.0",
    id: method,
    method,
    params,
  });
  const result = await postJsonRpc(rpcUrl, body, { "content-type": "application/json" });

  return { method, ...result };
}

async function callSignedRpc(method: string, params: unknown[]): Promise<RpcResult> {
  const body = JSON.stringify({
    jsonrpc: "2.0",
    id: method,
    method,
    params,
  });
  const hostname = `mainnet.polygon.managedblockchain.${ambRegion}.amazonaws.com`;
  const signer = new SignatureV4({
    credentials: defaultProvider(),
    region: ambRegion,
    service: "managedblockchain",
    sha256: Sha256,
  });
  const signed = await signer.sign({
    protocol: "https:",
    hostname,
    method: "POST",
    path: "/",
    headers: {
      "content-type": "application/json",
      host: hostname,
    },
    body,
  });
  const result = await postJsonRpc(`https://${hostname}`, body, signed.headers as Record<string, string>);

  return { method, ...result };
}

function hexWeiToPol(value: unknown) {
  if (typeof value !== "string" || !value.startsWith("0x")) {
    return null;
  }

  try {
    return formatEther(BigInt(value));
  } catch {
    return null;
  }
}

async function main() {
  const envText = await readSecretString(envSecretId);
  const entries = parseEnv(envText);
  const rpcUrl = entries.get("XUPRA_KYA_BLOCKCHAIN_RPC_URL");
  const configuredChainId = entries.get("XUPRA_KYA_BLOCKCHAIN_CHAIN_ID") ?? null;
  const rpcProvider = entries.get("XUPRA_KYA_BLOCKCHAIN_RPC_PROVIDER") ?? null;

  if (!rpcUrl) {
    throw new Error(`${envSecretId} does not define XUPRA_KYA_BLOCKCHAIN_RPC_URL.`);
  }

  const wallet = new Wallet(await readSecretString(walletSecretId));
  const configuredChain = await callConfiguredRpc(rpcUrl, "eth_chainId", []);
  const configuredBlockNumber = await callConfiguredRpc(rpcUrl, "eth_blockNumber", []);
  const configuredBalance = await callConfiguredRpc(rpcUrl, "eth_getBalance", [wallet.address, "latest"]);
  const shouldCheckSigv4 = rpcProvider === "aws-managed-blockchain-access" || rpcUrl.includes(".managedblockchain.");
  const signedChainId = shouldCheckSigv4 ? await callSignedRpc("eth_chainId", []) : null;
  const signedBlockNumber = shouldCheckSigv4 ? await callSignedRpc("eth_blockNumber", []) : null;
  const signedBalance = shouldCheckSigv4 ? await callSignedRpc("eth_getBalance", [wallet.address, "latest"]) : null;

  console.log(JSON.stringify({
    envSecretId,
    walletSecretId,
    configuredChainId,
    rpcProvider,
    walletAddress: wallet.address,
    configuredAccess: {
      chainId: configuredChain,
      blockNumber: configuredBlockNumber,
      balance: {
        ...configuredBalance,
        pol: hexWeiToPol(configuredBalance.result),
      },
    },
    sigv4Access: shouldCheckSigv4 ? {
      region: ambRegion,
      chainId: signedChainId,
      blockNumber: signedBlockNumber,
      balance: {
        ...signedBalance,
        pol: signedBalance ? hexWeiToPol(signedBalance.result) : null,
      },
    } : null,
  }, null, 2));

  const configuredOk = configuredChain.ok && configuredBlockNumber.ok && configuredBalance.ok;
  const sigv4Ok = Boolean(signedChainId?.ok && signedBlockNumber?.ok && signedBalance?.ok);

  if (!configuredOk && (!shouldCheckSigv4 || !sigv4Ok)) {
    process.exitCode = 2;
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

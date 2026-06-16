import { JsonRpcProvider, Wallet, formatEther, hexlify, isAddress, toUtf8Bytes } from "ethers";

import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { getRuntimeSecret } from "@/lib/security/runtime-secrets";
import {
  TRUST_REGISTRY_PRODUCT_NAME,
  sha256Hex,
  stableStringify,
} from "@/KYAregistry/services/registry";

type AnchorCertificate = {
  id: string;
  certificateId: string;
  canonicalJson: unknown;
  signedCertificateJson: unknown;
  publicUrl: string | null;
};

export type BlockchainAnchorRow = {
  id: string;
  certificateId: string;
  canonicalSha256: string;
  signedCertificateSha256: string;
  anchorPayloadJson: unknown;
  chain: string;
  chainId: number;
  network: string;
  rpcProvider: string | null;
  fromAddress: string | null;
  toAddress: string | null;
  transactionHash: string | null;
  blockNumber: string | null;
  blockHash: string | null;
  blockTimestamp: Date | null;
  confirmationCount: number;
  status: string;
  failureReason: string | null;
  broadcastedAt: Date | null;
  anchoredAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

function enabled() {
  return env.XUPRA_KYA_BLOCKCHAIN_ANCHOR_ENABLED === "true";
}

function requiredChainId() {
  if (!env.XUPRA_KYA_BLOCKCHAIN_CHAIN_ID) {
    throw new Error("XUPRA_KYA_BLOCKCHAIN_CHAIN_ID is required for blockchain anchoring.");
  }

  return env.XUPRA_KYA_BLOCKCHAIN_CHAIN_ID;
}

function rpcUrl() {
  if (!env.XUPRA_KYA_BLOCKCHAIN_RPC_URL) {
    throw new Error("XUPRA_KYA_BLOCKCHAIN_RPC_URL is required for blockchain anchoring.");
  }

  return env.XUPRA_KYA_BLOCKCHAIN_RPC_URL;
}

function explorerTemplate() {
  if (env.XUPRA_KYA_BLOCKCHAIN_EXPLORER_TX_URL_TEMPLATE) {
    return env.XUPRA_KYA_BLOCKCHAIN_EXPLORER_TX_URL_TEMPLATE;
  }

  switch (env.XUPRA_KYA_BLOCKCHAIN_CHAIN_ID) {
    case 137:
      return "https://polygonscan.com/tx/{transactionHash}";
    case 80002:
      return "https://amoy.polygonscan.com/tx/{transactionHash}";
    case 11155111:
      return "https://sepolia.etherscan.io/tx/{transactionHash}";
    case 1:
      return "https://etherscan.io/tx/{transactionHash}";
    default:
      return undefined;
  }
}

function toExplorerUrl(transactionHash: string | null) {
  const template = explorerTemplate();

  if (!template || !transactionHash) {
    return null;
  }

  return template.replace("{transactionHash}", transactionHash);
}

function sanitizeAnchorErrorMessage(message: string) {
  return message
    .replace(/billingtoken=[^&\s)"'}]+/gi, "billingtoken=redacted")
    .replace(/(XUPRA_KYA_BLOCKCHAIN_RPC_URL=)[^\s]+/gi, "$1redacted")
    .replace(/https:\/\/[^\s)"'}?]+\/?\?[^\s)"'}]+/gi, (value) => {
      try {
        const url = new URL(value);
        return `${url.origin}${url.pathname}?redacted`;
      } catch {
        return "https://redacted";
      }
    })
    .slice(0, 2000);
}

function sha256Prefixed(value: unknown) {
  return `sha256:${sha256Hex(stableStringify(value))}`;
}

function buildAnchorPayload(certificate: AnchorCertificate) {
  const canonicalSha256 = sha256Prefixed(certificate.canonicalJson);
  const signedCertificateSha256 = sha256Prefixed(certificate.signedCertificateJson);

  return {
    payload: {
      version: "xupra-kya-chain-anchor-v1",
      issuer: TRUST_REGISTRY_PRODUCT_NAME,
      certificateId: certificate.certificateId,
      certificateUrl: certificate.publicUrl,
      canonicalSha256,
      signedCertificateSha256,
    },
    canonicalSha256,
    signedCertificateSha256,
  };
}

async function loadCertificate(certificateId: string) {
  const certificate = await prisma.trustCertificate.findUnique({
    where: { certificateId },
    select: {
      id: true,
      certificateId: true,
      canonicalJson: true,
      signedCertificateJson: true,
      publicUrl: true,
    },
  });

  if (!certificate) {
    throw new Error(`KYA certificate ${certificateId} was not found.`);
  }

  return certificate;
}

export function isBlockchainAnchoringEnabled() {
  return enabled();
}

export async function getBlockchainAnchorSignerPrivateKey() {
  return getRuntimeSecret({
    name: "kya-blockchain-anchor-private-key",
    fallback: env.XUPRA_KYA_BLOCKCHAIN_ANCHOR_PRIVATE_KEY,
    required: true,
  });
}

export async function createPendingBlockchainAnchor(certificateId: string) {
  const certificate = await loadCertificate(certificateId);
  const chainId = requiredChainId();
  const { payload, canonicalSha256, signedCertificateSha256 } = buildAnchorPayload(certificate);

  return prisma.trustCertificateBlockchainAnchor.upsert({
    where: {
      certificateDbId_chainId_canonicalSha256: {
        certificateDbId: certificate.id,
        chainId,
        canonicalSha256,
      },
    },
    update: {
      certificateId: certificate.certificateId,
      signedCertificateSha256,
      anchorPayloadJson: payload,
      chain: env.XUPRA_KYA_BLOCKCHAIN_CHAIN,
      network: env.XUPRA_KYA_BLOCKCHAIN_NETWORK,
      rpcProvider: env.XUPRA_KYA_BLOCKCHAIN_RPC_PROVIDER,
      failureReason: null,
      status: "pending",
    },
    create: {
      certificateDbId: certificate.id,
      certificateId: certificate.certificateId,
      canonicalSha256,
      signedCertificateSha256,
      anchorPayloadJson: payload,
      chain: env.XUPRA_KYA_BLOCKCHAIN_CHAIN,
      chainId,
      network: env.XUPRA_KYA_BLOCKCHAIN_NETWORK,
      rpcProvider: env.XUPRA_KYA_BLOCKCHAIN_RPC_PROVIDER,
    },
  });
}

export async function anchorCertificateOnBlockchain(certificateId: string) {
  if (!enabled()) {
    throw new Error("Blockchain anchoring is disabled.");
  }

  const chainId = requiredChainId();
  const provider = new JsonRpcProvider(rpcUrl(), chainId, {
    batchMaxCount: 1,
  });
  const privateKey = await getBlockchainAnchorSignerPrivateKey();
  const wallet = new Wallet(privateKey, provider);
  const anchor = await createPendingBlockchainAnchor(certificateId);
  const toAddress = env.XUPRA_KYA_BLOCKCHAIN_ANCHOR_TO_ADDRESS || wallet.address;

  if (!isAddress(toAddress)) {
    throw new Error("XUPRA_KYA_BLOCKCHAIN_ANCHOR_TO_ADDRESS must be a valid EVM address.");
  }

  const anchorText = stableStringify(anchor.anchorPayloadJson);
  const data = hexlify(toUtf8Bytes(anchorText));

  try {
    const balance = await provider.getBalance(wallet.address);

    if (balance <= BigInt(0)) {
      throw new Error(
        `KYA blockchain anchor wallet ${wallet.address} has ${formatEther(balance)} POL on ${env.XUPRA_KYA_BLOCKCHAIN_NETWORK}; fund it before retrying.`,
      );
    }

    const txRequest = {
      to: toAddress,
      value: BigInt(0),
      data,
    };
    const estimatedGas = await provider.estimateGas({
      ...txRequest,
      from: wallet.address,
    });
    const gasLimit = (estimatedGas * BigInt(120)) / BigInt(100);
    const feeData = await provider.getFeeData();
    const tx = await wallet.sendTransaction({
      ...txRequest,
      gasLimit,
      maxFeePerGas: feeData.maxFeePerGas ?? undefined,
      maxPriorityFeePerGas: feeData.maxPriorityFeePerGas ?? undefined,
    });

    await prisma.trustCertificateBlockchainAnchor.update({
      where: { id: anchor.id },
      data: {
        status: "broadcasted",
        transactionHash: tx.hash,
        fromAddress: wallet.address,
        toAddress,
        broadcastedAt: new Date(),
        failureReason: null,
      },
    });

    const receipt = await tx.wait(env.XUPRA_KYA_BLOCKCHAIN_CONFIRMATIONS);

    if (!receipt) {
      return prisma.trustCertificateBlockchainAnchor.findUniqueOrThrow({
        where: { id: anchor.id },
      });
    }

    const block = await provider.getBlock(receipt.blockNumber);
    return prisma.trustCertificateBlockchainAnchor.update({
      where: { id: anchor.id },
      data: {
        status: "anchored",
        blockNumber: String(receipt.blockNumber),
        blockHash: receipt.blockHash,
        blockTimestamp: block?.timestamp ? new Date(block.timestamp * 1000) : null,
        confirmationCount: env.XUPRA_KYA_BLOCKCHAIN_CONFIRMATIONS,
        anchoredAt: new Date(),
        failureReason: null,
      },
    });
  } catch (error) {
    const message = sanitizeAnchorErrorMessage(
      error instanceof Error ? error.message : "Blockchain anchor transaction failed.",
    );

    return prisma.trustCertificateBlockchainAnchor.update({
      where: { id: anchor.id },
      data: {
        status: "failed",
        failureReason: message,
      },
    });
  }
}

export async function getLatestBlockchainAnchorForCertificate(certificateDbId: string) {
  return prisma.trustCertificateBlockchainAnchor.findFirst({
    where: { certificateDbId },
    orderBy: [
      { anchoredAt: "desc" },
      { broadcastedAt: "desc" },
      { createdAt: "desc" },
    ],
  });
}

export function toPublicBlockchainProof(anchor: BlockchainAnchorRow | null) {
  if (!anchor) {
    return {
      status: enabled() ? "not_anchored" : "disabled",
      chain: env.XUPRA_KYA_BLOCKCHAIN_CHAIN,
      chainId: env.XUPRA_KYA_BLOCKCHAIN_CHAIN_ID ?? null,
      network: env.XUPRA_KYA_BLOCKCHAIN_NETWORK,
    };
  }

  return {
    status: anchor.status,
    chain: anchor.chain,
    chainId: anchor.chainId,
    network: anchor.network,
    canonicalSha256: anchor.canonicalSha256,
    signedCertificateSha256: anchor.signedCertificateSha256,
    transactionHash: anchor.transactionHash,
    explorerUrl: toExplorerUrl(anchor.transactionHash),
    blockNumber: anchor.blockNumber,
    blockHash: anchor.blockHash,
    blockTimestamp: anchor.blockTimestamp?.toISOString() ?? null,
    anchoredAt: anchor.anchoredAt?.toISOString() ?? null,
    confirmations: anchor.confirmationCount,
    failureReason: anchor.failureReason,
  };
}

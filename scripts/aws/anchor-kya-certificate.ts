import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

import { anchorCertificateOnBlockchain } from "@/KYAregistry/services/blockchain-anchor";
import { prisma } from "@/lib/prisma";

async function main() {
  const certificateId = process.argv[2]?.trim();

  if (!certificateId) {
    throw new Error("Usage: npm run aws:anchor-kya-certificate -- <CERTIFICATE_ID>");
  }

  const anchor = await anchorCertificateOnBlockchain(certificateId);

  console.log(JSON.stringify({
    certificateId: anchor.certificateId,
    status: anchor.status,
    chain: anchor.chain,
    chainId: anchor.chainId,
    network: anchor.network,
    canonicalSha256: anchor.canonicalSha256,
    signedCertificateSha256: anchor.signedCertificateSha256,
    transactionHash: anchor.transactionHash,
    blockNumber: anchor.blockNumber,
    blockHash: anchor.blockHash,
    anchoredAt: anchor.anchoredAt?.toISOString() ?? null,
    failureReason: anchor.failureReason,
  }, null, 2));

  if (anchor.status === "failed") {
    process.exitCode = 2;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
}).finally(async () => {
  await prisma.$disconnect();
});

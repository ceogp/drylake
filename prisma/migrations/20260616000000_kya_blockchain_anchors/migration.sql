-- CreateTable
CREATE TABLE "TrustCertificateBlockchainAnchor" (
    "id" TEXT NOT NULL,
    "certificateDbId" TEXT NOT NULL,
    "certificateId" TEXT NOT NULL,
    "canonicalSha256" TEXT NOT NULL,
    "signedCertificateSha256" TEXT NOT NULL,
    "anchorPayloadJson" JSONB NOT NULL,
    "chain" TEXT NOT NULL,
    "chainId" INTEGER NOT NULL,
    "network" TEXT NOT NULL,
    "rpcProvider" TEXT,
    "fromAddress" TEXT,
    "toAddress" TEXT,
    "transactionHash" TEXT,
    "blockNumber" TEXT,
    "blockHash" TEXT,
    "blockTimestamp" TIMESTAMP(3),
    "confirmationCount" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "failureReason" TEXT,
    "broadcastedAt" TIMESTAMP(3),
    "anchoredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TrustCertificateBlockchainAnchor_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TrustCertificateBlockchainAnchor_transactionHash_key" ON "TrustCertificateBlockchainAnchor"("transactionHash");
CREATE UNIQUE INDEX "TrustCertificateBlockchainAnchor_certificateDbId_chainId_canonicalSha256_key" ON "TrustCertificateBlockchainAnchor"("certificateDbId", "chainId", "canonicalSha256");
CREATE INDEX "TrustCertificateBlockchainAnchor_certificateId_idx" ON "TrustCertificateBlockchainAnchor"("certificateId");
CREATE INDEX "TrustCertificateBlockchainAnchor_certificateDbId_createdAt_idx" ON "TrustCertificateBlockchainAnchor"("certificateDbId", "createdAt");
CREATE INDEX "TrustCertificateBlockchainAnchor_status_createdAt_idx" ON "TrustCertificateBlockchainAnchor"("status", "createdAt");
CREATE INDEX "TrustCertificateBlockchainAnchor_chainId_canonicalSha256_idx" ON "TrustCertificateBlockchainAnchor"("chainId", "canonicalSha256");

-- AddForeignKey
ALTER TABLE "TrustCertificateBlockchainAnchor" ADD CONSTRAINT "TrustCertificateBlockchainAnchor_certificateDbId_fkey" FOREIGN KEY ("certificateDbId") REFERENCES "TrustCertificate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

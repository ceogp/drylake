import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findRegistryCase: vi.fn(),
  createRegistryEvent: vi.fn(),
  updateRegistryAsset: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    trustRegistryCase: {
      findUnique: mocks.findRegistryCase,
    },
    trustRegistryEvent: {
      create: mocks.createRegistryEvent,
    },
    trustRegistryAsset: {
      update: mocks.updateRegistryAsset,
    },
  },
}));

vi.mock("@/KYAregistry/services/billing", () => ({
  createAndSendTrustInvoice: vi.fn(),
  createTrustMonthlyInvoiceSubscription: vi.fn(),
  onboardingScanInvoiceLineItems: vi.fn(),
  isTrustInvoicePaid: (input: { status?: string | null; paidAt?: Date | null }) =>
    input.status === "paid" || Boolean(input.paidAt),
}));

vi.mock("@/KYAregistry/services/certificates", () => ({
  createSignedTrustCertificate: vi.fn(),
}));

vi.mock("@/KYAregistry/services/publication", () => ({
  publishTrustCertificateArtifacts: vi.fn(),
}));

vi.mock("@/KYAregistry/services/blockchain-anchor", () => ({
  createPendingBlockchainAnchor: vi.fn(),
  isBlockchainAnchoringEnabled: vi.fn(() => false),
}));

import {
  probeRegistryMcpEndpoint,
  recordRegistryCommercialEvent,
  type McpEndpointProbeResult,
} from "@/KYAregistry/services/operator";

function fakeProbeResult(endpointUrl: string): McpEndpointProbeResult {
  const result = {
    endpointUrl,
    checkedAt: "2026-06-17T00:00:00.000Z",
    ok: true,
    status: "passed" as const,
    latencyMs: 120,
    serverVersion: { name: "seller-mcp", version: "1.0.0" },
    capabilities: { tools: {} },
    tools: [{ name: "settlement.quote", title: "Settlement Quote" }],
    toolListingStatus: "listed" as const,
    errorCategory: null,
    errorMessage: null,
    evidenceHash: "sha256:test-probe",
  };

  return result;
}

describe("operator MCP endpoint probe and commercial ledger event", () => {
  beforeEach(() => {
    mocks.findRegistryCase.mockReset();
    mocks.createRegistryEvent.mockReset();
    mocks.updateRegistryAsset.mockReset();
  });

  it("records a remote MCP endpoint probe as case evidence", async () => {
    mocks.findRegistryCase.mockResolvedValue({
      id: "case-1",
      assets: [
        {
          id: "asset-1",
          endpointUrl: "https://seller.example/mcp",
          agentCardUrl: null,
          sourceUrl: null,
          metadataJson: null,
        },
      ],
    });
    mocks.createRegistryEvent.mockResolvedValue({ id: "event-1" });

    const result = await probeRegistryMcpEndpoint({
      registryCaseId: "case-1",
      registryAssetId: "asset-1",
    }, async ({ endpointUrl }) => fakeProbeResult(endpointUrl));

    expect(result.ok).toBe(true);
    expect(result.tools[0]?.name).toBe("settlement.quote");
    expect(mocks.createRegistryEvent).toHaveBeenCalledWith({
      data: {
        registryCaseId: "case-1",
        eventType: "mcp_connection_probe",
        title: "Xupra connected to remote MCP endpoint",
        detail: "https://seller.example/mcp",
        metadataJson: {
          version: "xupra-kya-mcp-probe-v1",
          registryAssetId: "asset-1",
          result,
        },
      },
    });
    expect(mocks.updateRegistryAsset).not.toHaveBeenCalled();
  });

  it("stores hashed commercial references without raw payment or buyer values", async () => {
    mocks.findRegistryCase.mockResolvedValue({
      id: "case-2",
      assets: [{ id: "asset-2" }],
    });
    mocks.createRegistryEvent.mockResolvedValue({ id: "event-2" });

    await recordRegistryCommercialEvent({
      registryCaseId: "case-2",
      registryAssetId: "asset-2",
      commercialEventType: "paid_usage_reported",
      paymentRail: "stripe",
      toolName: "research.search",
      paymentReference: "stripe_invoice_123",
      buyerReference: "buyer@example.com",
      amountReference: "USD 25.00",
      occurredAt: "2026-06-17T01:00:00.000Z",
      notes: "private sales note",
    });

    const call = mocks.createRegistryEvent.mock.calls[0]?.[0];
    expect(call.data.eventType).toBe("commercial_ledger_event");
    expect(call.data.metadataJson.paymentReferenceHash).toMatch(/^sha256:/);
    expect(call.data.metadataJson.buyerReferenceHash).toMatch(/^sha256:/);
    expect(call.data.metadataJson.amountReferenceHash).toMatch(/^sha256:/);
    expect(call.data.metadataJson.notesHash).toMatch(/^sha256:/);
    expect(call.data.metadataJson.recordHash).toMatch(/^sha256:/);
    expect(JSON.stringify(call.data.metadataJson)).not.toContain("stripe_invoice_123");
    expect(JSON.stringify(call.data.metadataJson)).not.toContain("buyer@example.com");
    expect(JSON.stringify(call.data.metadataJson)).not.toContain("private sales note");
  });
});

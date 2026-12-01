import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import {
  buildAgentRegistry,
  hasAgentIdentityPlan,
  nextAgentIdentity,
  parseAgentIdentityRequest,
  readStoredAgentIdentity,
  writeAgentIdentityRecord,
} from "./agentIdentity.ts";

test("agent identity assigns an owner and records approval", () => {
  const request = parseAgentIdentityRequest({
    name: "toolGateway",
    configPath: ".cursor/mcp.json",
    action: "approve",
  });
  assert.ok(request);
  const stored = nextAgentIdentity({}, request, "owner@example.com");
  const [row] = buildAgentRegistry(
    [{ name: "toolGateway", configPath: ".cursor/mcp.json", severity: "high", riskFlags: ["unpinned"] }],
    stored,
  );
  assert.equal(row.owner, "owner@example.com");
  assert.equal(row.approval, "approved");
  assert.equal(row.needsApproval, true);
  assert.equal(hasAgentIdentityPlan("security_pro"), true);
  assert.equal(hasAgentIdentityPlan("pro"), false);
});

test("agent identity record omits secret values and rejects escaped paths", () => {
  assert.equal(parseAgentIdentityRequest({ name: "tool", configPath: "../mcp.json", action: "own" }), null);
  const dir = mkdtempSync(path.join(tmpdir(), "drylake-agent-id-"));
  try {
    const file = writeAgentIdentityRecord(dir, "abc123", [{
      name: "toolGateway",
      configPath: ".cursor/mcp.json",
      risk: "unpinned",
      owner: "owner@example.com",
      approval: "owned",
      needsApproval: false,
    }]);
    const body = readFileSync(file, "utf8");
    assert.equal(body.includes("sk-"), false);
    assert.match(body, /toolGateway/);
    const restored = readStoredAgentIdentity({ "toolGateway\n.cursor/mcp.json": { owner: "owner@example.com", approved: false } });
    assert.equal(restored["toolGateway\n.cursor/mcp.json"]?.owner, "owner@example.com");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

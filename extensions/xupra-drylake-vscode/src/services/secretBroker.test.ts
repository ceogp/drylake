import assert from "node:assert/strict";
import test from "node:test";

import {
  auditIntervalMs,
  auditLaunchPlan,
  auditPrompt,
  buildAuditBrief,
  createVaultKey,
  openSecret,
  parseSealRequest,
  placeholderFor,
  readAssignment,
  replaceAssignmentLine,
  replacementLine,
  sealSecret,
} from "./secretBroker.ts";

const sampleValue = "sk-test-value-should-not-leak";

test("seals and opens a secret with AES-256-GCM", () => {
  const key = createVaultKey();
  const sealed = sealSecret({
    key,
    path: ".env",
    variableName: "OPENAI_API_KEY",
    value: sampleValue,
  });

  assert.equal(sealed.version, 1);
  assert.equal(JSON.stringify(sealed).includes(sampleValue), false);
  assert.equal(openSecret(sealed, key), sampleValue);
});

test("rejects a swapped path", () => {
  const key = createVaultKey();
  const sealed = sealSecret({
    key,
    path: ".env",
    variableName: "OPENAI_API_KEY",
    value: sampleValue,
  });

  assert.throws(() => openSecret({ ...sealed, path: "other.env" }, key));
});

test("replaces one env assignment and refuses a placeholder or a private key", () => {
  assert.equal(readAssignment("OPENAI_API_KEY=sk-test-value-should-not-leak", "OPENAI_API_KEY"), sampleValue);
  assert.equal(readAssignment(`OPENAI_API_KEY=${placeholderFor("OPENAI_API_KEY")}`, "OPENAI_API_KEY"), null);
  assert.equal(readAssignment("-----BEGIN RSA PRIVATE KEY-----", "OPENAI_API_KEY"), null);
  assert.equal(replacementLine("OPENAI_API_KEY"), "OPENAI_API_KEY=${drylake:OPENAI_API_KEY}");
});

test("audit brief names the secret and omits the value", () => {
  const brief = buildAuditBrief({
    score: 62,
    rank: "Operator",
    mcpServers: [{ name: "toolGateway", configPath: ".cursor/mcp.json", riskFlags: ["unpinned"] }],
    secrets: [{ variableName: "OPENAI_API_KEY", path: ".env", line: 1, type: "api key" }],
    findings: [{ title: "toolGateway MCP risk", path: ".cursor/mcp.json", severity: "high" }],
  });

  assert.match(brief, /OPENAI_API_KEY/);
  assert.match(brief, /toolGateway/);
  assert.equal(brief.includes(sampleValue), false);
  assert.match(auditPrompt(brief), /Do not ask for secret values/);
});

test("audit interval accepts the configured choices", () => {
  assert.equal(auditIntervalMs("off"), 0);
  assert.equal(auditIntervalMs("5m"), 300_000);
  assert.equal(auditIntervalMs("10m"), 600_000);
  assert.equal(auditIntervalMs("30m"), 1_800_000);
  assert.equal(auditIntervalMs("1h"), 3_600_000);
});

test("audit launch sends only the brief and blocks write flags", () => {
  const prompt = auditPrompt("Score 62/100 (Operator).\nSecret names:\n- OPENAI_API_KEY at .env:1");
  const claude = auditLaunchPlan("claude", prompt);
  const codex = auditLaunchPlan("codex", prompt);
  const blocked = ["--yolo", "--dangerously-skip-permissions", "--dangerously-bypass-approvals-and-sandbox"];

  assert.equal(claude.command, "claude");
  assert.equal(claude.args.at(-1), prompt);
  assert.equal(codex.command, "codex");
  assert.equal(codex.args.at(-1), prompt);
  assert.equal(codex.args.includes("--sandbox"), true);
  assert.equal(codex.args.includes("read-only"), true);
  for (const flag of blocked) {
    assert.equal(claude.args.includes(flag), false);
    assert.equal(codex.args.includes(flag), false);
  }
  assert.throws(() => auditLaunchPlan("cursor", prompt));
});

test("seal request stays inside the workspace", () => {
  assert.deepEqual(parseSealRequest({ path: ".env", line: 4, variableName: "OPENAI_API_KEY" }), {
    path: ".env",
    line: 4,
    variableName: "OPENAI_API_KEY",
  });
  assert.equal(parseSealRequest({ path: "../.env", line: 1, variableName: "OPENAI_API_KEY" }), null);
  assert.equal(parseSealRequest({ path: "C:/secrets.env", line: 1, variableName: "OPENAI_API_KEY" }), null);
  assert.equal(parseSealRequest({ path: ".env", line: 1, variableName: "not a name" }), null);
});

test("replacement keeps the rest of the file and drops the value", () => {
  const source = ["PUBLIC=ok", `OPENAI_API_KEY=${sampleValue}`, "OTHER=1", ""].join("\r\n");
  const replaced = replaceAssignmentLine(source, 2, "OPENAI_API_KEY");

  assert.equal(replaced.value, sampleValue);
  assert.equal(replaced.next.includes(sampleValue), false);
  assert.match(replaced.next, /OPENAI_API_KEY=\$\{drylake:OPENAI_API_KEY\}/);
  assert.match(replaced.next, /PUBLIC=ok/);
  assert.throws(() => replaceAssignmentLine(replaced.next, 2, "OPENAI_API_KEY"));
  assert.throws(() => replaceAssignmentLine("-----BEGIN RSA PRIVATE KEY-----\r\nabc", 1, "OPENAI_API_KEY"));
});

import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { createVaultKey, openSecret, readVault, sealSecret, writeVaultRecord } from "./secretBroker.ts";

const sampleValue = "sk-test-value-should-not-leak";

test("vault file round trip does not store the plaintext", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "drylake-vault-"));
  try {
    const key = createVaultKey();
    const sealed = sealSecret({
      key,
      path: ".env",
      variableName: "OPENAI_API_KEY",
      value: sampleValue,
    });
    writeVaultRecord(dir, sealed);

    const stored = readFileSync(path.join(dir, "records.json"), "utf8");
    assert.equal(stored.includes(sampleValue), false);
    const [loaded] = readVault(dir);
    assert.equal(openSecret(loaded, key), sampleValue);
    assert.throws(() => openSecret({ ...loaded, variableName: "OTHER_KEY" }, key));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

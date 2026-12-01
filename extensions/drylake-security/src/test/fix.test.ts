import { describe, it } from "node:test";
import { expect } from "./expect";

import { analyzeText, codeWindow } from "../review/analyze";
import { buildFixPrompt, restoreRedactedLines } from "../fix/prompt";

describe("fix prompts and applying AI fixes", () => {
  const source = [
    "import { exec } from 'child_process';",
    'const password = "Zx9!kLm2Qp7Rt4Vw";',
    "export function run(branch) {",
    "  exec(`git log ${branch}`);",
    "}",
  ].join("\n");

  it("builds a prompt with no secret values", () => {
    const [finding] = analyzeText("src/run.ts", source).filter((f) => f.ruleId === "js.command-injection");
    const w = codeWindow(source, finding.line!, 5);
    const prompt = buildFixPrompt(finding, { ...w, language: "js" });
    expect(prompt).toContain("Shell command built from variables");
    expect(prompt).toContain("src/run.ts:4");
    expect(prompt).not.toContain("Zx9!kLm2Qp7Rt4Vw");
  });

  it("restores original lines the AI left untouched", () => {
    const original = source;
    const sent = codeWindow(source, 3, 10).code;
    const aiOutput = sent.replace("exec(`git log ${branch}`);", "execFile('git', ['log', branch]);");
    const restored = restoreRedactedLines(original, sent, aiOutput);
    expect(restored.safe).toBe(true);
    expect(restored.text).toContain("Zx9!kLm2Qp7Rt4Vw");
    expect(restored.text).toContain("execFile('git', ['log', branch]);");
  });

  it("refuses to write redaction markers into a file", () => {
    const sent = codeWindow(source, 2, 10).code;
    const aiOutput = sent.replace('const password = "<REDACTED>";', 'const password = "<REDACTED>"; // TODO');
    expect(restoreRedactedLines(source, sent, aiOutput).safe).toBe(false);
  });
});

import { describe, it } from "node:test";
import { expect } from "./expect";

import { addDryLakeToHermesConfig } from "../autopilot/hermes";
import { isLocalEndpoint, parseTriage, triagePrompt } from "../autopilot/llm";
import { analyzeText } from "../review/analyze";

const server = { command: "C:/Code/Code.exe", args: ["C:/Users/u/.drylake/mcp-server.js"], env: { ELECTRON_RUN_AS_NODE: "1" } };

describe("Hermes Agent integration", () => {
  it("adds DryLake to an existing mcp_servers block without touching other servers", () => {
    const before = "model: hermes3\nmcp_servers:\n  github:\n    command: npx\n    args: [\"-y\", \"@modelcontextprotocol/server-github\"]\ntoolsets: [terminal]\n";
    const after = addDryLakeToHermesConfig(before, server)!;
    expect(after).toContain("  drylake:\n    command: \"C:/Code/Code.exe\"");
    expect(after).toContain("  github:\n    command: npx");
    expect(after).toContain("toolsets: [terminal]");
    expect(after).toContain("ELECTRON_RUN_AS_NODE: \"1\"");
    expect(addDryLakeToHermesConfig(after, server)).toBe(undefined);
  });

  it("creates the block when the config has none, or when it is empty", () => {
    expect(addDryLakeToHermesConfig("model: hermes3\n", server)).toContain("model: hermes3\n\nmcp_servers:\n  drylake:");
    expect(addDryLakeToHermesConfig("", server)!.startsWith("mcp_servers:\n  drylake:")).toBe(true);
    expect(addDryLakeToHermesConfig("mcp_servers: {}\n", server)).toContain("mcp_servers:\n  drylake:");
  });
});

describe("local LLM agent", () => {
  it("only treats this machine / private networks as local", () => {
    expect(isLocalEndpoint("http://127.0.0.1:11434/v1")).toBe(true);
    expect(isLocalEndpoint("http://localhost:1234/v1")).toBe(true);
    expect(isLocalEndpoint("http://192.168.1.20:8080/v1")).toBe(true);
    expect(isLocalEndpoint("https://api.openai.com/v1")).toBe(false);
  });

  it("parses model verdicts defensively", () => {
    expect(parseTriage('Sure! {"verdict":"real","confidence":0.9,"reason":"user input reaches the shell","replacement":"execFile(\'git\', [b]);"}')?.replacement).toBe("execFile('git', [b]);");
    expect(parseTriage('{"verdict":"false_positive","confidence":2,"reason":"constant","replacement":"x"}')).toEqual({ verdict: "false_positive", confidence: 1, reason: "constant", replacement: undefined });
    expect(parseTriage('{"verdict":"maybe"}')?.verdict).toBe("unsure");
    expect(parseTriage("no json here")).toBe(undefined);
  });

  it("includes the user's past decisions in the prompt", () => {
    const f = analyzeText("src/a.ts", "exec(`ls ${dir}`)")[0];
    const p = triagePrompt(f, { startLine: 1, code: "exec(`ls ${dir}`)" }, ["- User treated as REAL and fixed it: exec(`rm ${x}`)"]);
    expect(p).toContain("past decisions");
    expect(p).toContain("Code window starting at line 1");
  });
});

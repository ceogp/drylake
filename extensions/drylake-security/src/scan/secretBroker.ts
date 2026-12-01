import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

export const VAULT_VERSION = 1;
const KEY_BYTES = 32;
const NONCE_BYTES = 12;

export type SealedSecret = {
  version: 1;
  id: string;
  path: string;
  variableName: string;
  nonce: string;
  ciphertext: string;
  tag: string;
};

export type AuditBriefInput = {
  score: number;
  rank: string;
  mcpServers: Array<{ name: string; configPath: string; riskFlags: string[] }>;
  secrets: Array<{ variableName?: string; path: string; line?: number; type: string }>;
  findings: Array<{ title: string; path?: string; severity: string }>;
};

export function createVaultKey() {
  return randomBytes(KEY_BYTES);
}

export function placeholderFor(variableName: string) {
  return `\${drylake:${variableName}}`;
}

export function replacementLine(variableName: string) {
  return `${variableName}=${placeholderFor(variableName)}`;
}

function associatedData(vaultId: string, filePath: string, variableName: string) {
  return Buffer.from(`${vaultId}\n${filePath}\n${variableName}`, "utf8");
}

export function sealSecret(params: {
  key: Buffer;
  path: string;
  variableName: string;
  value: string;
}): SealedSecret {
  if (params.key.length !== KEY_BYTES) {
    throw new Error("Vault key must be 32 bytes.");
  }

  const id = randomBytes(16).toString("hex");
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv("aes-256-gcm", params.key, nonce);
  cipher.setAAD(associatedData(id, params.path, params.variableName));
  const ciphertext = Buffer.concat([cipher.update(params.value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    version: VAULT_VERSION,
    id,
    path: params.path,
    variableName: params.variableName,
    nonce: nonce.toString("base64"),
    ciphertext: ciphertext.toString("base64"),
    tag: tag.toString("base64"),
  };
}

export function openSecret(record: SealedSecret, key: Buffer) {
  if (record.version !== VAULT_VERSION) {
    throw new Error("Unsupported vault record.");
  }
  if (key.length !== KEY_BYTES) {
    throw new Error("Vault key must be 32 bytes.");
  }

  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(record.nonce, "base64"));
  decipher.setAAD(associatedData(record.id, record.path, record.variableName));
  decipher.setAuthTag(Buffer.from(record.tag, "base64"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(record.ciphertext, "base64")),
    decipher.final(),
  ]);
  return plaintext.toString("utf8");
}

export function readAssignment(line: string, variableName: string) {
  const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
  if (!match || match[1] !== variableName) {
    return null;
  }

  let value = match[2].trim();
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    value = value.slice(1, -1);
  }
  if (!value || value === placeholderFor(variableName)) {
    return null;
  }
  if (value.includes("PRIVATE KEY")) {
    return null;
  }
  return value;
}

export function buildAuditBrief(input: AuditBriefInput) {
  const mcpLines = input.mcpServers.map((server) => {
    const flags = server.riskFlags.length > 0 ? server.riskFlags.join(", ") : "none";
    return `- ${server.name} at ${server.configPath} (${flags})`;
  });
  const secretLines = input.secrets.map((secret) => {
    const name = secret.variableName ?? secret.type;
    const line = secret.line ? `:${secret.line}` : "";
    return `- ${name} at ${secret.path}${line}`;
  });
  const findingLines = input.findings.map((finding) => {
    return `- ${finding.severity}: ${finding.title}${finding.path ? ` at ${finding.path}` : ""}`;
  });

  return [
    `Score ${input.score}/100 (${input.rank}).`,
    "MCP servers:",
    mcpLines.join("\n") || "- none",
    "Secret names:",
    secretLines.join("\n") || "- none",
    "Findings:",
    findingLines.join("\n") || "- none",
    "Secret values are not included.",
  ].join("\n");
}

export function auditIntervalMs(value: unknown) {
  switch (value) {
    case "5m":
      return 5 * 60 * 1000;
    case "10m":
      return 10 * 60 * 1000;
    case "30m":
      return 30 * 60 * 1000;
    case "1h":
      return 60 * 60 * 1000;
    default:
      return 0;
  }
}

export function auditPrompt(brief: string) {
  return [
    "Review this redacted DryLake scan.",
    "Say whether anything new looks leaked or at risk.",
    "Do not ask for secret values and do not invent values.",
    "",
    brief,
  ].join("\n");
}

const BLOCKED_AUDIT_ARGS = [
  "--yolo",
  "--dangerously-skip-permissions",
  "--dangerously-bypass-approvals-and-sandbox",
];

export function auditLaunchPlan(agent: string, prompt: string) {
  if (agent !== "claude" && agent !== "codex") {
    throw new Error("Audit agent must be claude or codex.");
  }
  if (!prompt.trim() || prompt.length > 20_000) {
    throw new Error("Audit prompt is empty or too long.");
  }

  const args = agent === "codex"
    ? ["exec", "--sandbox", "read-only", "--skip-git-repo-check", prompt]
    : ["--print", "--permission-mode", "plan", prompt];

  if (args.some((arg) => BLOCKED_AUDIT_ARGS.includes(arg))) {
    throw new Error("Audit launch used a blocked flag.");
  }

  return { command: agent, args };
}

export function isWorkspaceRelativePath(value: string) {
  const normalized = value.replace(/\\/g, "/");
  if (!normalized || normalized.startsWith("/") || /^[A-Za-z]:/.test(normalized)) {
    return false;
  }
  return normalized.split("/").every((part) => part !== "" && part !== "." && part !== "..");
}

export function parseSealRequest(input: unknown) {
  if (!input || typeof input !== "object") {
    return null;
  }

  const record = input as { path?: unknown; line?: unknown; variableName?: unknown };
  if (typeof record.path !== "string" || !isWorkspaceRelativePath(record.path)) {
    return null;
  }
  if (typeof record.variableName !== "string" || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(record.variableName)) {
    return null;
  }
  if (typeof record.line !== "number" || !Number.isInteger(record.line) || record.line < 1) {
    return null;
  }

  return {
    path: record.path.replace(/\\/g, "/"),
    line: record.line,
    variableName: record.variableName,
  };
}

export function replaceAssignmentLine(source: string, lineNumber: number, variableName: string) {
  if (!Number.isInteger(lineNumber) || lineNumber < 1) {
    throw new Error("Secret line is outside the file.");
  }

  const newline = source.includes("\r\n") ? "\r\n" : "\n";
  const lines = source.split(/\r?\n/);
  const lastContentIndex = source.endsWith("\n") ? lines.length - 2 : lines.length - 1;
  const index = lineNumber - 1;
  if (index < 0 || index > lastContentIndex) {
    throw new Error("Secret line is outside the file.");
  }

  const value = readAssignment(lines[index] ?? "", variableName);
  if (value === null) {
    throw new Error("That line cannot be sealed.");
  }

  lines[index] = replacementLine(variableName);
  return { next: lines.join(newline), value };
}

export function defaultVaultDir(home = os.homedir()) {
  return path.join(home, ".drylake", "vault");
}

export function auditWorkingDirectory(home = os.homedir()) {
  return path.join(home, ".drylake", "audit-workdir");
}

function vaultFile(dir: string) {
  return path.join(dir, "records.json");
}

function isSealedSecret(value: unknown): value is SealedSecret {
  if (!value || typeof value !== "object") {
    return false;
  }
  const record = value as SealedSecret;
  return record.version === VAULT_VERSION
    && typeof record.id === "string"
    && typeof record.path === "string"
    && typeof record.variableName === "string"
    && typeof record.nonce === "string"
    && typeof record.ciphertext === "string"
    && typeof record.tag === "string";
}

export function readVault(dir: string) {
  const file = vaultFile(dir);
  if (!existsSync(file)) {
    return [] as SealedSecret[];
  }

  const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
  if (!Array.isArray(parsed) || !parsed.every(isSealedSecret)) {
    throw new Error("Vault file is not a list of sealed records.");
  }
  return parsed;
}

export function writeVaultRecord(dir: string, record: SealedSecret) {
  const records = readVault(dir).filter((item) => item.id !== record.id);
  records.push(record);
  mkdirSync(dir, { recursive: true });
  writeFileSync(vaultFile(dir), JSON.stringify(records, null, 2), { mode: 0o600 });
}

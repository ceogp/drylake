import { DescribeInstancesCommand, EC2Client } from "@aws-sdk/client-ec2";
import { GetSecretValueCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const region = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || "ap-northeast-1";
const sshUser = process.env.DEPLOY_SSH_USER || "ubuntu";
const sshKeySecretId = process.env.DEPLOY_SSH_KEY_SECRET_ID || "xupra-drylake/production/deploy-ssh-key";
const ec2 = new EC2Client({ region });
const secrets = new SecretsManagerClient({ region });

function resolveBinary(name: "ssh" | "ssh-keygen") {
  if (process.platform !== "win32") {
    return name;
  }

  const gitBinary = path.join(process.env.ProgramFiles || "C:\\Program Files", "Git", "usr", "bin", `${name}.exe`);
  if (existsSync(gitBinary)) {
    return gitBinary;
  }

  return name;
}

async function run(command: string, args: string[], options: { stdio?: "inherit" | "ignore" } = {}) {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: options.stdio ?? "inherit",
      shell: false,
    });

    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) {
        resolve();
        return;
      }

      reject(new Error(`${command} ${args.join(" ")} failed with exit code ${code ?? "unknown"}.`));
    });
  });
}

async function runQuiet(command: string, args: string[]) {
  try {
    await run(command, args, { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

async function securePrivateKeyFile(targetPath: string) {
  if (process.platform === "win32") {
    const username = process.env.USERNAME;
    if (!username) {
      throw new Error("USERNAME is required to secure the SSH private key on Windows.");
    }

    await run("icacls", [
      targetPath,
      "/inheritance:r",
      "/grant:r",
      `${username}:(F)`,
      "/grant:r",
      "SYSTEM:(F)",
    ], { stdio: "ignore" });
    return;
  }

  await fs.chmod(targetPath, 0o600);
}

function stripWrappingQuotes(value: string) {
  const trimmed = value.trim();

  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }

  return trimmed;
}

async function readSecret(secretId: string) {
  const response = await secrets.send(new GetSecretValueCommand({ SecretId: secretId }));
  const content = response.SecretString ?? "";

  if (!content.trim()) {
    throw new Error(`Secret ${secretId} is empty.`);
  }

  return content;
}

async function choosePrivateKey(secretContent: string, targetPath: string) {
  const raw = stripWrappingQuotes(secretContent).replace(/\r/g, "");
  const candidates = [raw, raw.replace(/\\n/g, "\n")];
  const sshKeygen = resolveBinary("ssh-keygen");

  try {
    const decoded = Buffer.from(raw, "base64").toString("utf8");
    if (decoded.includes("PRIVATE KEY")) {
      candidates.push(decoded);
    }
  } catch {
    // Ignore base64 decode failures.
  }

  for (const candidate of candidates) {
    const normalized = candidate.endsWith("\n") ? candidate : `${candidate}\n`;
    await fs.writeFile(targetPath, normalized, { encoding: "utf8", mode: 0o600 });
    await securePrivateKeyFile(targetPath);

    if (await runQuiet(sshKeygen, ["-y", "-f", targetPath])) {
      return;
    }
  }

  throw new Error("Unable to decode a valid SSH private key from Secrets Manager.");
}

async function resolveDeployHost() {
  if (process.env.DEPLOY_HOST) {
    return process.env.DEPLOY_HOST;
  }

  const response = await ec2.send(new DescribeInstancesCommand({
    Filters: [
      { Name: "tag:Name", Values: ["xupra-drylake-production-app"] },
      { Name: "instance-state-name", Values: ["running"] },
    ],
  }));
  const host = response.Reservations?.flatMap((reservation) => reservation.Instances ?? [])
    .map((instance) => instance.PublicIpAddress)
    .find(Boolean);

  if (!host) {
    throw new Error("Unable to resolve production deploy host.");
  }

  return host;
}

async function main() {
  const command = process.argv.slice(2).join(" ").trim();

  if (!command) {
    throw new Error("Usage: npm run aws:prod-ssh -- <remote command>");
  }

  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "xupra-prod-ssh-"));
  const keyPath = path.join(tempDir, "deploy_key");
  const knownHostsPath = path.join(tempDir, "known_hosts");

  try {
    await choosePrivateKey(await readSecret(sshKeySecretId), keyPath);
    await fs.writeFile(knownHostsPath, "", "utf8");

    await run(resolveBinary("ssh"), [
      "-i",
      keyPath,
      "-o",
      "IdentitiesOnly=yes",
      "-o",
      "StrictHostKeyChecking=accept-new",
      "-o",
      `UserKnownHostsFile=${knownHostsPath}`,
      `${sshUser}@${await resolveDeployHost()}`,
      command,
    ]);
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

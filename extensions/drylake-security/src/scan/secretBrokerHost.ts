import { execFile } from "node:child_process";
import { mkdirSync } from "node:fs";
import { promisify } from "node:util";
import * as vscode from "vscode";

import {
  auditIntervalMs,
  auditLaunchPlan,
  auditPrompt,
  auditWorkingDirectory,
  buildAuditBrief,
  createVaultKey,
  defaultVaultDir,
  parseSealRequest,
  placeholderFor,
  replaceAssignmentLine,
  sealSecret,
  writeVaultRecord,
} from "./secretBroker";
import { runSecurityScan, type GuardScanResult } from "./securityScanner";

const execFileAsync = promisify(execFile);
const VAULT_KEY_SECRET = "drylake.vaultKey";

let auditRunning = false;

function briefFromScan(scan: GuardScanResult) {
  return buildAuditBrief({
    score: scan.score,
    rank: scan.rank,
    mcpServers: scan.mcpServers.map((server) => ({
      name: server.name,
      configPath: server.configPath,
      riskFlags: server.riskFlags,
    })),
    secrets: scan.secrets.map((secret) => ({
      variableName: secret.variableName,
      path: secret.path,
      line: secret.line,
      type: secret.type,
    })),
    findings: scan.findings.slice(0, 12).map((finding) => ({
      title: finding.title,
      path: finding.path,
      severity: finding.severity,
    })),
  });
}

async function commandOnPath(command: string) {
  const finder = process.platform === "win32" ? "where" : "which";
  try {
    await execFileAsync(finder, [command], { timeout: 5_000, windowsHide: true });
    return true;
  } catch {
    return false;
  }
}

async function loadOrCreateVaultKey(secrets: vscode.SecretStorage) {
  const existing = await secrets.get(VAULT_KEY_SECRET);
  if (existing) {
    const key = Buffer.from(existing, "base64");
    if (key.length !== 32) {
      throw new Error("The saved vault key is unusable. DryLake did not replace it.");
    }
    return key;
  }

  const key = createVaultKey();
  await secrets.store(VAULT_KEY_SECRET, key.toString("base64"));
  return key;
}

async function chooseSealRequest() {
  const scan = await runSecurityScan(vscode.workspace.getConfiguration("drylake"));
  const items = scan.secrets.flatMap((secret) => {
    const request = parseSealRequest({
      path: secret.path,
      line: secret.line,
      variableName: secret.variableName,
    });
    if (!request) {
      return [];
    }
    return [{
      label: request.variableName,
      description: `${request.path}:${request.line}`,
      request,
    }];
  });

  if (items.length === 0) {
    void vscode.window.showInformationMessage("DryLake did not find a named secret assignment to seal.");
    return null;
  }

  const picked = await vscode.window.showQuickPick(items, {
    placeHolder: "Seal a named secret",
    ignoreFocusOut: true,
  });
  return picked?.request ?? null;
}

export async function sealWorkspaceSecret(context: vscode.ExtensionContext, raw?: unknown) {
  const request = parseSealRequest(raw) ?? await chooseSealRequest();
  if (!request) {
    return;
  }

  const folder = vscode.workspace.workspaceFolders?.[0];
  if (!folder) {
    void vscode.window.showErrorMessage("Open a workspace folder before sealing a secret.");
    return;
  }

  const uri = vscode.Uri.joinPath(folder.uri, ...request.path.split("/"));
  let source: string;
  try {
    source = Buffer.from(await vscode.workspace.fs.readFile(uri)).toString("utf8");
  } catch {
    void vscode.window.showErrorMessage(`DryLake could not read ${request.path}.`);
    return;
  }

  try {
    replaceAssignmentLine(source, request.line, request.variableName);
  } catch (error) {
    void vscode.window.showErrorMessage(error instanceof Error ? error.message : "That line cannot be sealed.");
    return;
  }

  // Automated end-to-end runs (DRYLAKE_E2E=1) confirm without the modal so the run does not block.
  const choice = process.env.DRYLAKE_E2E === "1" ? "Seal" : await vscode.window.showWarningMessage(
    `Seal ${request.variableName} in ${request.path}? The line becomes ${request.variableName}=${placeholderFor(request.variableName)}. The value stays on this machine, outside the project.`,
    { modal: true },
    "Seal",
  );
  if (choice !== "Seal") {
    return;
  }

  let current: ReturnType<typeof replaceAssignmentLine>;
  try {
    const latest = Buffer.from(await vscode.workspace.fs.readFile(uri)).toString("utf8");
    current = replaceAssignmentLine(latest, request.line, request.variableName);
  } catch (error) {
    void vscode.window.showErrorMessage(error instanceof Error ? error.message : "That line cannot be sealed.");
    return;
  }

  try {
    const key = await loadOrCreateVaultKey(context.secrets);
    const sealed = sealSecret({
      key,
      path: request.path,
      variableName: request.variableName,
      value: current.value,
    });
    writeVaultRecord(defaultVaultDir(), sealed);
    await vscode.workspace.fs.writeFile(uri, Buffer.from(current.next, "utf8"));
  } catch (error) {
    void vscode.window.showErrorMessage(error instanceof Error ? error.message : "DryLake could not seal that secret.");
    return;
  }

  void vscode.window.showInformationMessage(`Sealed ${request.variableName} in ${request.path}. Scan again to refresh the list.`);
}

export async function runSecurityAudit(output: vscode.OutputChannel, options?: { reveal?: boolean }) {
  if (!vscode.workspace.workspaceFolders?.[0]) {
    void vscode.window.showWarningMessage("Open a workspace folder before running the secrets audit.");
    return;
  }
  if (auditRunning) {
    return;
  }

  auditRunning = true;
  try {
    const agent = vscode.workspace.getConfiguration("drylake").get<string>("audit.agent", "claude");
    const scan = await runSecurityScan(vscode.workspace.getConfiguration("drylake"));
    const prompt = auditPrompt(briefFromScan(scan));
    const plan = auditLaunchPlan(agent, prompt);
    if (!await commandOnPath(plan.command)) {
      void vscode.window.showWarningMessage(`DryLake skipped the audit because ${plan.command} is not on PATH.`);
      return;
    }

    const cwd = auditWorkingDirectory();
    mkdirSync(cwd, { recursive: true });
    if (options?.reveal !== false) {
      output.show(true);
    }
    output.appendLine(`DryLake audit ${new Date().toISOString()} via ${plan.command}`);
    output.appendLine(prompt);

    const result = await execFileAsync(plan.command, plan.args, {
      cwd,
      timeout: 120_000,
      maxBuffer: 200_000,
      windowsHide: true,
    });
    if (result.stdout) {
      output.appendLine(result.stdout.toString());
    }
    if (result.stderr) {
      output.appendLine(result.stderr.toString());
    }
    void vscode.window.showInformationMessage("DryLake audit finished. The review is in the DryLake Audit output.");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    output.appendLine(message);
    void vscode.window.showErrorMessage("DryLake audit did not finish. The DryLake Audit output has the details.");
  } finally {
    auditRunning = false;
  }
}

export function startSecurityAuditTimer(output: vscode.OutputChannel) {
  let timer: ReturnType<typeof setInterval> | undefined;

  const arm = () => {
    if (timer) {
      clearInterval(timer);
      timer = undefined;
    }

    const interval = vscode.workspace.getConfiguration("drylake").get<string>("audit.interval", "off");
    const delay = auditIntervalMs(interval);
    if (delay <= 0) {
      return;
    }

    timer = setInterval(() => {
      void runSecurityAudit(output, { reveal: false });
    }, delay);
  };

  arm();
  const subscription = vscode.workspace.onDidChangeConfiguration((event) => {
    if (event.affectsConfiguration("drylake.audit.interval") || event.affectsConfiguration("drylake.audit.agent")) {
      arm();
    }
  });

  return new vscode.Disposable(() => {
    if (timer) {
      clearInterval(timer);
    }
    subscription.dispose();
  });
}

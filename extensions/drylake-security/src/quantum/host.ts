import * as vscode from "vscode";

import { type QuantumFile, type QuantumResult, isQuantumCandidate, quantumCheck } from "./check";

const INCLUDE = "**/{*.ts,*.tsx,*.js,*.jsx,*.mjs,*.cjs,*.mts,*.cts,*.py,*.go,*.java,*.kt,*.kts,*.scala,*.cs,*.rs,*.c,*.cc,*.cpp,*.cxx,*.h,*.hpp,*.rb,*.php,*.swift,*.dart,*.ex,*.exs,*.conf,*.cnf,*.yaml,*.yml,*.toml,*.ini,*.properties,*.tf,*.pem,*.key,*.p8,id_rsa,id_dsa,id_ecdsa,id_ed25519,authorized_keys,Caddyfile,.gitignore}";
const EXCLUDE = "{**/node_modules/**,**/.git/**,**/.next/**,**/.nuxt/**,**/dist/**,**/build/**,**/out/**,**/coverage/**,**/.venv/**,**/venv/**,**/site-packages/**,**/__pycache__/**,**/target/**,**/bin/**,**/obj/**,**/vendor/**,**/Pods/**,**/.gradle/**,**/*.min.js,**/.drylake/**}";
const MAX_FILES = 6000;
const MAX_BYTES = 600 * 1024;

export type QuantumRun = QuantumResult & { scannedAt: string; files: number; folder: string };

export async function runQuantumCheck(token?: vscode.CancellationToken): Promise<QuantumRun | undefined> {
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (!folder) return undefined;
  const uris = await vscode.workspace.findFiles(new vscode.RelativePattern(folder, INCLUDE), EXCLUDE, MAX_FILES, token);
  const files: Array<QuantumFile & { abs: string }> = [];
  for (let i = 0; i < uris.length; i += 32) {
    if (token?.isCancellationRequested) break;
    const batch = await Promise.all(uris.slice(i, i + 32).map(async (uri) => {
      try {
        const path = vscode.workspace.asRelativePath(uri, false).replace(/\\/g, "/");
        if (!isQuantumCandidate(path)) return undefined;
        const stat = await vscode.workspace.fs.stat(uri);
        if (stat.size > MAX_BYTES) return undefined;
        return { path, text: Buffer.from(await vscode.workspace.fs.readFile(uri)).toString("utf8"), abs: uri.fsPath };
      } catch {
        return undefined;
      }
    }));
    for (const f of batch) if (f) files.push(f);
  }
  const result = quantumCheck(files);
  const abs = new Map(files.map((f) => [f.path, f.abs]));
  return {
    ...result,
    findings: result.findings.map((f) => ({ ...f, absPath: f.file ? abs.get(f.file) : undefined })),
    scannedAt: new Date().toISOString(),
    files: files.length,
    folder: folder.name,
  };
}

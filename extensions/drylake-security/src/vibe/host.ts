import * as vscode from "vscode";

import { type VibeFile, type VibeResult, vibeCheck } from "./check";

const INCLUDE = "**/{*.ts,*.tsx,*.js,*.jsx,*.mjs,*.cjs,*.vue,*.svelte,*.astro,*.py,*.sql,*.rules,*.html,.env,.env.*,.gitignore,package.json,database.rules.json,firebase.json}";
const EXCLUDE = "{**/node_modules/**,**/.git/**,**/.next/**,**/.nuxt/**,**/dist/**,**/build/**,**/out/**,**/coverage/**,**/.venv/**,**/venv/**,**/.vercel/**,**/.turbo/**,**/.svelte-kit/**,**/.expo/**,**/vendor/**,**/*.min.js,**/.drylake/**}";
const MAX_FILES = 4000;
const MAX_BYTES = 400 * 1024;

export type VibeRun = VibeResult & { scannedAt: string; files: number; folder: string };

export async function runVibeCheck(token?: vscode.CancellationToken): Promise<VibeRun | undefined> {
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (!folder) return undefined;
  const uris = await vscode.workspace.findFiles(new vscode.RelativePattern(folder, INCLUDE), EXCLUDE, MAX_FILES, token);
  const files: Array<VibeFile & { abs: string }> = [];
  for (let i = 0; i < uris.length; i += 32) {
    if (token?.isCancellationRequested) break;
    const batch = await Promise.all(uris.slice(i, i + 32).map(async (uri) => {
      try {
        const stat = await vscode.workspace.fs.stat(uri);
        if (stat.size > MAX_BYTES) return undefined;
        const text = Buffer.from(await vscode.workspace.fs.readFile(uri)).toString("utf8");
        return { path: vscode.workspace.asRelativePath(uri, false).replace(/\\/g, "/"), text, abs: uri.fsPath };
      } catch {
        return undefined;
      }
    }));
    for (const f of batch) if (f) files.push(f);
  }
  const result = vibeCheck(files);
  const abs = new Map(files.map((f) => [f.path, f.abs]));
  return {
    ...result,
    findings: result.findings.map((f) => ({ ...f, absPath: f.file ? abs.get(f.file) : undefined })),
    scannedAt: new Date().toISOString(),
    files: files.length,
    folder: folder.name,
  };
}

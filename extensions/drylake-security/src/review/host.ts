import * as vscode from "vscode";

import type { Finding } from "../core/findings";
import type { CodeResult } from "../core/store";
import { analyzeText } from "./analyze";
import { LANGUAGE_BY_EXTENSION } from "./rules";

const MAX_BYTES = 512 * 1024;
const ALWAYS_DIRS = ["node_modules", ".git", ".next", ".nuxt", "dist", "build", "out", "coverage", ".venv", "venv", "__pycache__", "vendor", "target", ".turbo", ".cache", ".drylake", ".test-dist", "bower_components", "Pods", ".gradle", ".idea"];
const EXTRA_NAMES = ["Dockerfile", "**/Dockerfile", "**/*.dockerfile"];

function includeGlob() {
  const exts = Object.keys(LANGUAGE_BY_EXTENSION).map((e) => e.slice(1));
  return `**/*.{${exts.join(",")}}`;
}

function relative(uri: vscode.Uri) {
  return vscode.workspace.asRelativePath(uri, false).replace(/\\/g, "/");
}

function isMinified(path: string, text: string) {
  if (/\.min\.(js|css)$|[.-]bundle\.js$|\.map$/.test(path)) return true;
  const firstLines = text.slice(0, 4000).split("\n");
  return firstLines.length <= 3 && text.length > 3000;
}

async function analyzeUri(uri: vscode.Uri): Promise<Finding[]> {
  try {
    const stat = await vscode.workspace.fs.stat(uri);
    if (stat.size > MAX_BYTES) return [];
    const open = vscode.workspace.textDocuments.find((d) => d.uri.toString() === uri.toString());
    const text = open ? open.getText() : Buffer.from(await vscode.workspace.fs.readFile(uri)).toString("utf8");
    const path = relative(uri);
    if (isMinified(path, text)) return [];
    return analyzeText(path, text).map((f) => ({ ...f, absPath: uri.fsPath }));
  } catch {
    return [];
  }
}

async function userExcludes(): Promise<string> {
  const extra = vscode.workspace.getConfiguration("drylake").get<string[]>("review.exclude", []).filter((g) => g && !g.includes(","));
  return `{${[...ALWAYS_DIRS.map((d) => `**/${d}/**`), ...extra].join(",")}}`;
}

export async function reviewWorkspace(token?: vscode.CancellationToken, onProgress?: (done: number, total: number) => void): Promise<CodeResult> {
  const max = vscode.workspace.getConfiguration("drylake").get<number>("review.maxFiles", 4000);
  const exclude = await userExcludes();
  const [main, ...extras] = await Promise.all([
    vscode.workspace.findFiles(includeGlob(), exclude, max + 1, token),
    ...EXTRA_NAMES.map((g) => vscode.workspace.findFiles(g, exclude, 50, token)),
  ]);
  const seen = new Set<string>();
  const uris = [...main, ...extras.flat()].filter((u) => !seen.has(u.toString()) && seen.add(u.toString()));
  const truncated = main.length > max;
  const files = uris.slice(0, max);
  const findings: Finding[] = [];
  const BATCH = 24;
  for (let i = 0; i < files.length; i += BATCH) {
    if (token?.isCancellationRequested) break;
    const batch = await Promise.all(files.slice(i, i + BATCH).map(analyzeUri));
    for (const list of batch) findings.push(...list);
    onProgress?.(Math.min(files.length, i + BATCH), files.length);
  }
  return { scannedAt: new Date().toISOString(), scope: "workspace", filesScanned: files.length, findings, truncated, files: files.map(relative) };
}

type GitChange = { uri: vscode.Uri };
type GitRepository = { state: { workingTreeChanges: GitChange[]; indexChanges: GitChange[]; untrackedChanges?: GitChange[] } };
type GitApi = { repositories: GitRepository[] };

export async function changedFiles(): Promise<vscode.Uri[] | undefined> {
  const ext = vscode.extensions.getExtension<{ getAPI(v: 1): GitApi }>("vscode.git");
  if (!ext) return undefined;
  const git = ext.isActive ? ext.exports : await ext.activate();
  const api = git.getAPI(1);
  if (!api.repositories.length) return undefined;
  const uris = new Map<string, vscode.Uri>();
  for (const repo of api.repositories) {
    for (const c of [...repo.state.workingTreeChanges, ...repo.state.indexChanges, ...(repo.state.untrackedChanges ?? [])]) {
      uris.set(c.uri.toString(), c.uri);
    }
  }
  return [...uris.values()];
}

export async function reviewUris(uris: vscode.Uri[], scope: CodeResult["scope"]): Promise<CodeResult> {
  const findings = (await Promise.all(uris.map(analyzeUri))).flat();
  return { scannedAt: new Date().toISOString(), scope, filesScanned: uris.length, findings, truncated: false, files: uris.map(relative) };
}

/** Re-check one document and merge into an existing result (on save / on open). */
export function mergeFileResult(previous: CodeResult | undefined, uri: vscode.Uri, fileFindings: Finding[]): CodeResult {
  const path = relative(uri);
  const kept = (previous?.raw ?? previous?.findings ?? []).filter((f) => f.file !== path);
  return {
    scannedAt: new Date().toISOString(),
    scope: previous?.scope ?? "file",
    filesScanned: previous?.filesScanned ?? 1,
    truncated: previous?.truncated ?? false,
    findings: [...kept, ...fileFindings],
    files: [path],
  };
}

export async function reviewDocument(doc: vscode.TextDocument): Promise<Finding[]> {
  if (doc.uri.scheme !== "file" || doc.getText().length > MAX_BYTES) return [];
  const path = relative(doc.uri);
  if (isMinified(path, doc.getText())) return [];
  return analyzeText(path, doc.getText()).map((f) => ({ ...f, absPath: doc.uri.fsPath }));
}

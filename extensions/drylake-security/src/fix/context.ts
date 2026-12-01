import * as vscode from "vscode";

import type { Finding } from "../core/findings";
import { codeWindow } from "../review/analyze";
import { type CodeContext, languageOfFile } from "./prompt";

export function uriForFinding(finding: Finding): vscode.Uri | undefined {
  if (finding.absPath) return vscode.Uri.file(finding.absPath);
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (finding.file && folder) return vscode.Uri.joinPath(folder.uri, finding.file);
  return undefined;
}

export type LoadedContext = CodeContext & { uri: vscode.Uri; original: string; documentVersion: number };

/** Read the code around a finding: redacted copy for the AI, original kept locally for applying. */
export async function loadContext(finding: Finding, radius = 12): Promise<LoadedContext | undefined> {
  const uri = uriForFinding(finding);
  if (!uri) return undefined;
  let doc: vscode.TextDocument;
  try {
    doc = await vscode.workspace.openTextDocument(uri);
  } catch {
    return undefined;
  }
  const text = doc.getText();
  const line = finding.line ?? 1;
  const w = codeWindow(text, line, radius);
  const original = text.split(/\r?\n/).slice(w.startLine - 1, w.endLine).join("\n");
  const language = String(finding.meta?.language ?? "") || languageOfFile(finding.file ?? uri.fsPath);
  return { ...w, language, uri, original, documentVersion: doc.version };
}

export async function openFinding(finding: Finding) {
  const uri = uriForFinding(finding);
  if (!uri) return;
  if (finding.absPath?.startsWith("editor-settings://")) {
    await vscode.commands.executeCommand("workbench.action.openSettings", "chat.tools");
    return;
  }
  try {
    const doc = await vscode.workspace.openTextDocument(uri);
    const line = Math.max(0, (finding.line ?? 1) - 1);
    const col = Math.max(0, (finding.column ?? 1) - 1);
    const editor = await vscode.window.showTextDocument(doc, { preview: false });
    const pos = new vscode.Position(line, col);
    editor.selection = new vscode.Selection(pos, finding.endColumn ? new vscode.Position(line, finding.endColumn - 1) : pos);
    editor.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenter);
  } catch {
    void vscode.window.showWarningMessage(`DryLake could not open ${finding.file ?? uri.fsPath}.`);
  }
}

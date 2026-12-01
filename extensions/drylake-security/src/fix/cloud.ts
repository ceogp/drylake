import * as vscode from "vscode";

import type { AccountService } from "../core/account";
import { ApiError } from "../core/api";
import type { Finding } from "../core/findings";
import { type LoadedContext, loadContext } from "./context";
import { restoreRedactedLines } from "./prompt";

export const PROPOSAL_SCHEME = "drylake-fix";

type FixResponse = { fix: { summary: string; explanation: string; replacement: string; confidence: "high" | "medium" | "low" } };

/** Holds proposed file contents for the diff view. */
export class ProposalProvider implements vscode.TextDocumentContentProvider {
  private readonly docs = new Map<string, string>();
  private readonly emitter = new vscode.EventEmitter<vscode.Uri>();
  readonly onDidChange = this.emitter.event;

  set(uri: vscode.Uri, text: string) {
    this.docs.set(uri.toString(), text);
    this.emitter.fire(uri);
  }

  delete(uri: vscode.Uri) {
    this.docs.delete(uri.toString());
  }

  provideTextDocumentContent(uri: vscode.Uri) {
    return this.docs.get(uri.toString()) ?? "";
  }
}

export type CloudFixOutcome = "applied" | "discarded" | "failed" | "upgrade";

export type CloudFixOptions = {
  /** Tests/demos only: skip the confirmation dialog and apply after showing the diff for this long. */
  autoApplyAfterMs?: number;
};

export async function fixWithDryLakeAi(finding: Finding, account: AccountService, proposals: ProposalProvider, options: CloudFixOptions = {}): Promise<CloudFixOutcome> {
  if (account.plan === "free") {
    const choice = await vscode.window.showInformationMessage(
      "DryLake AI writes the fix for you and shows a diff before anything changes. It's part of Pro ($10/month), and you can try it free for 7 days.",
      { modal: true, detail: "On the Free plan, use 'Fix with my AI' to send the same prompt to Claude Code, Cursor, or Copilot." },
      "Start 7-day free trial",
      "Fix with my AI instead",
    );
    if (choice === "Start 7-day free trial") await account.openUpgrade("pro");
    if (choice === "Fix with my AI instead") await vscode.commands.executeCommand("drylake.fixWithMyAi", finding.id);
    return "upgrade";
  }

  const ctx = await loadContext(finding, 20);
  if (!ctx) {
    void vscode.window.showWarningMessage("DryLake AI needs a file to edit for this finding. Use 'Fix with my AI' for settings-level issues.");
    return "failed";
  }

  let response: FixResponse;
  try {
    response = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: `DryLake AI is fixing: ${finding.title}`, cancellable: false },
      () => account.api.request<FixResponse>("POST", "/api/v1/review/fix", {
        finding: {
          ruleId: finding.ruleId,
          title: finding.title,
          severity: finding.severity,
          category: finding.category,
          cwe: finding.cwe,
          message: finding.message,
          fix: finding.fix,
          tab: finding.tab,
        },
        file: { path: finding.file ?? "", language: ctx.language || "text" },
        window: { startLine: ctx.startLine, endLine: ctx.endLine, code: ctx.code },
        focusLine: finding.line ?? ctx.startLine,
        sourceClient: account.editor(),
      }),
    );
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) {
      await account.refresh();
      void vscode.window.showWarningMessage(error.message, "See plans").then((c) => c && account.openUpgrade("pro"));
      return "upgrade";
    }
    void vscode.window.showErrorMessage(`DryLake AI fix failed: ${error instanceof Error ? error.message : String(error)}`);
    return "failed";
  }

  return reviewAndApply(finding, ctx, response.fix, proposals, options, "DryLake AI");
}

export type ProposedFix = { summary: string; explanation: string; replacement: string; confidence: string };

/** Shows a proposed fix as a diff and applies it on approval. Used by DryLake AI (cloud) and the local agent. */
export async function reviewAndApply(finding: Finding, ctx: LoadedContext, fix: ProposedFix, proposals: ProposalProvider, options: CloudFixOptions = {}, source = "DryLake AI"): Promise<CloudFixOutcome> {
  const restored = restoreRedactedLines(ctx.original, ctx.code, fix.replacement);
  const doc = await vscode.workspace.openTextDocument(ctx.uri);
  const range = new vscode.Range(ctx.startLine - 1, 0, ctx.endLine - 1, doc.lineAt(Math.min(doc.lineCount - 1, ctx.endLine - 1)).text.length);
  const current = doc.getText(range);
  if (current.replace(/\r\n/g, "\n") !== ctx.original.replace(/\r\n/g, "\n")) {
    void vscode.window.showWarningMessage(`The file changed while ${source} was working. Run the fix again.`);
    return "failed";
  }

  const full = doc.getText();
  const eol = doc.eol === vscode.EndOfLine.CRLF ? "\r\n" : "\n";
  const before = full.slice(0, doc.offsetAt(range.start));
  const after = full.slice(doc.offsetAt(range.end));
  const proposed = `${before}${restored.text.replace(/\r?\n/g, eol)}${after}`;
  const proposalUri = vscode.Uri.from({ scheme: PROPOSAL_SCHEME, path: ctx.uri.path, query: String(Date.now()) });
  proposals.set(proposalUri, proposed);
  await vscode.commands.executeCommand("vscode.diff", ctx.uri, proposalUri, `${source} fix: ${finding.title} (${fix.confidence} confidence)`, { preview: true });

  const detail = `${fix.summary}\n\n${fix.explanation}${restored.safe ? "" : "\n\n⚠ The fix touches a line that contained a redacted secret. DryLake will not write it automatically — copy the parts you want from the diff."}`;
  const actions = restored.safe ? ["Apply fix", "Discard"] : ["Discard"];
  let choice: string | undefined;
  if (options.autoApplyAfterMs !== undefined) {
    void vscode.window.showInformationMessage(`${source} fix ready — ${fix.summary}`);
    await new Promise((r) => setTimeout(r, options.autoApplyAfterMs));
    choice = restored.safe ? "Apply fix" : "Discard";
  } else {
    choice = await vscode.window.showInformationMessage(`${source} fix ready — ${fix.summary}`, { modal: true, detail }, ...actions);
  }
  proposals.delete(proposalUri);

  if (choice !== "Apply fix") return "discarded";
  if (doc.version !== ctx.documentVersion && doc.getText(range).replace(/\r\n/g, "\n") !== ctx.original.replace(/\r\n/g, "\n")) {
    void vscode.window.showWarningMessage("The file changed after the diff was shown. Nothing was applied.");
    return "failed";
  }
  const edit = new vscode.WorkspaceEdit();
  edit.replace(ctx.uri, range, restored.text.replace(/\r?\n/g, eol));
  const ok = await vscode.workspace.applyEdit(edit);
  if (ok) {
    await doc.save();
    void vscode.window.showInformationMessage("Fix applied and saved. DryLake re-checked the file.");
    return "applied";
  }
  return "failed";
}

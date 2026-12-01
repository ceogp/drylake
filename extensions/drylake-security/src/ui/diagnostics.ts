import * as vscode from "vscode";

import type { Finding, Severity } from "../core/findings";
import type { Store } from "../core/store";
import { uriForFinding } from "../fix/context";

const LEVEL: Record<Severity, vscode.DiagnosticSeverity> = {
  critical: vscode.DiagnosticSeverity.Error,
  high: vscode.DiagnosticSeverity.Error,
  medium: vscode.DiagnosticSeverity.Warning,
  low: vscode.DiagnosticSeverity.Information,
  info: vscode.DiagnosticSeverity.Hint,
};

export class DiagnosticsBridge implements vscode.Disposable {
  readonly collection = vscode.languages.createDiagnosticCollection("DryLake");
  private readonly byDiagnostic = new WeakMap<vscode.Diagnostic, string>();

  constructor(private readonly store: Store) {}

  refresh() {
    this.collection.clear();
    const byUri = new Map<string, { uri: vscode.Uri; items: vscode.Diagnostic[] }>();
    for (const f of this.store.allFindings()) {
      if (!f.line) continue;
      const uri = uriForFinding(f);
      if (!uri || f.absPath?.startsWith("editor-settings://")) continue;
      const line = f.line - 1;
      const range = new vscode.Range(line, Math.max(0, (f.column ?? 1) - 1), line, f.endColumn ? f.endColumn - 1 : 500);
      const d = new vscode.Diagnostic(range, `${f.title}: ${f.message}`, LEVEL[f.severity]);
      d.source = "DryLake";
      d.code = f.cwe ? { value: `${f.ruleId} · ${f.cwe}`, target: vscode.Uri.parse(`https://cwe.mitre.org/data/definitions/${f.cwe.replace("CWE-", "")}.html`) } : f.ruleId;
      this.byDiagnostic.set(d, f.id);
      const entry = byUri.get(uri.toString()) ?? { uri, items: [] };
      entry.items.push(d);
      byUri.set(uri.toString(), entry);
    }
    for (const { uri, items } of byUri.values()) this.collection.set(uri, items);
  }

  findingFor(d: vscode.Diagnostic): Finding | undefined {
    const id = this.byDiagnostic.get(d);
    return id ? this.store.findById(id) : undefined;
  }

  dispose() {
    this.collection.dispose();
  }
}

export class FixCodeActions implements vscode.CodeActionProvider {
  static readonly kinds = [vscode.CodeActionKind.QuickFix];

  constructor(private readonly bridge: DiagnosticsBridge, private readonly isPaid: () => boolean) {}

  provideCodeActions(_doc: vscode.TextDocument, _range: vscode.Range, ctx: vscode.CodeActionContext): vscode.CodeAction[] {
    const actions: vscode.CodeAction[] = [];
    for (const d of ctx.diagnostics) {
      if (d.source !== "DryLake") continue;
      const f = this.bridge.findingFor(d);
      if (!f) continue;
      const ai = new vscode.CodeAction(`DryLake AI: fix "${f.title}"${this.isPaid() ? "" : " (Pro)"}`, vscode.CodeActionKind.QuickFix);
      ai.command = { command: "drylake.fixWithDryLakeAi", title: "Fix with DryLake AI", arguments: [f.id] };
      ai.diagnostics = [d];
      ai.isPreferred = this.isPaid();
      const mine = new vscode.CodeAction(`Fix with my AI (Claude / Cursor / Copilot)`, vscode.CodeActionKind.QuickFix);
      mine.command = { command: "drylake.fixWithMyAi", title: "Fix with my AI", arguments: [f.id] };
      mine.diagnostics = [d];
      const ignore = new vscode.CodeAction(`Ignore "${f.title}" here`, vscode.CodeActionKind.QuickFix);
      ignore.command = { command: "drylake.ignoreFinding", title: "Ignore", arguments: [f.id] };
      ignore.diagnostics = [d];
      actions.push(ai, mine, ignore);
    }
    return actions;
  }
}

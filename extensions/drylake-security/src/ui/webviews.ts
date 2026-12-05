import { randomBytes } from "node:crypto";
import * as vscode from "vscode";

import type { TabId } from "../core/findings";
import type { ViewModel } from "./viewModel";

export type WebviewMessage =
  | { type: "ready" }
  | { type: "signIn" | "signOut" | "export" | "auditLog" | "clearIgnored" | "scanAll" }
  | { type: "upgrade"; plan?: "pro" | "enterprise" }
  | { type: "scan"; tab: TabId; scope?: "workspace" | "changes" | "file" }
  | { type: "open" | "fixMine" | "fixAi" | "ignore"; id: string }
  | { type: "inspect" | "approve" | "setOwner"; serverKey: string }
  | { type: "seal"; path: string; line?: number; name: string }
  | { type: "openPath"; path: string; line?: number }
  | { type: "setTab"; tab: TabId }
  | { type: "openDashboard"; tab?: TabId }
  | { type: "agentToggle" | "agentSetup" | "agentRun" | "connectAgents" }
  | { type: "inboxApply" | "inboxFalsePositive" | "inboxReal" | "undoLearning" | "firewallUnallow"; id: string }
  | { type: "firewallOnFor"; clients: Array<"claude" | "codex"> }
  | { type: "firewallOn" | "firewallOff" | "firewallTest" | "firewallLog" | "firewallMode" | "vibeCheck" | "vibeBadge" | "quantumCheck" };

function html(webview: vscode.Webview, extensionUri: vscode.Uri, mode: "sidebar" | "dashboard") {
  const nonce = randomBytes(16).toString("base64");
  const css = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, "media", "app.css"));
  const js = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, "media", "app.js"));
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource} data:; style-src ${webview.cspSource}; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link rel="stylesheet" href="${css}">
<title>DryLake Security</title>
</head>
<body class="mode-${mode}">
<div id="app" aria-live="polite"><div class="boot"><div class="radar"></div></div></div>
<script nonce="${nonce}" src="${js}"></script>
</body>
</html>`;
}

export class DashboardPanel {
  private panel?: vscode.WebviewPanel;
  private tab: TabId = "code";

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly getModel: (tab: TabId, mode: "dashboard") => ViewModel,
    private readonly onMessage: (msg: WebviewMessage) => void,
  ) {}

  get activeTab() {
    return this.tab;
  }

  get visible() {
    return Boolean(this.panel);
  }

  show(tab?: TabId) {
    if (tab) this.tab = tab;
    if (this.panel) {
      this.panel.reveal(undefined, false);
      this.push();
      return;
    }
    this.panel = vscode.window.createWebviewPanel("drylake.dashboard", "DryLake Security", vscode.ViewColumn.One, {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, "media")],
    });
    this.panel.iconPath = vscode.Uri.joinPath(this.extensionUri, "media", "icon.png");
    this.panel.webview.html = html(this.panel.webview, this.extensionUri, "dashboard");
    this.panel.webview.onDidReceiveMessage((msg: WebviewMessage) => {
      if (msg.type === "setTab") this.tab = msg.tab;
      if (msg.type === "ready") this.push();
      this.onMessage(msg);
    });
    this.panel.onDidDispose(() => (this.panel = undefined));
  }

  push() {
    void this.panel?.webview.postMessage({ type: "state", state: this.getModel(this.tab, "dashboard") });
  }

  /** Recorded demos: drive the panel (move a visible pointer, click, scroll). */
  demo(action: Record<string, unknown>) {
    return this.panel?.webview.postMessage({ type: "demo", ...action });
  }
}

export class SidebarProvider implements vscode.WebviewViewProvider {
  private view?: vscode.WebviewView;

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly getModel: (tab: TabId, mode: "sidebar") => ViewModel,
    private readonly onMessage: (msg: WebviewMessage) => void,
  ) {}

  resolveWebviewView(view: vscode.WebviewView) {
    this.view = view;
    view.webview.options = { enableScripts: true, localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, "media")] };
    view.webview.html = html(view.webview, this.extensionUri, "sidebar");
    view.webview.onDidReceiveMessage((msg: WebviewMessage) => {
      if (msg.type === "ready") this.push();
      this.onMessage(msg);
    });
    view.onDidChangeVisibility(() => view.visible && this.push());
  }

  push() {
    void this.view?.webview.postMessage({ type: "state", state: this.getModel("code", "sidebar") });
  }
}

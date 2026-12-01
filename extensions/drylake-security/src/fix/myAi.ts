import * as vscode from "vscode";

import type { Finding } from "../core/findings";
import { loadContext } from "./context";
import { buildFixPrompt, slugFor } from "./prompt";

type Assistant = "claude-code" | "hermes" | "cursor" | "copilot" | "clipboard";

const LABELS: Record<Assistant, { label: string; detail: string }> = {
  "claude-code": { label: "$(terminal) Claude Code", detail: "Opens a terminal and starts `claude` with the fix prompt" },
  hermes: { label: "$(terminal) Hermes Agent", detail: "Opens Hermes in a terminal with the fix prompt on your clipboard (approvals stay on)" },
  cursor: { label: "$(comment-discussion) Cursor chat", detail: "Puts the prompt in Cursor's agent chat" },
  copilot: { label: "$(copilot) GitHub Copilot (agent mode)", detail: "Opens Copilot Chat with the prompt" },
  clipboard: { label: "$(clippy) Copy prompt", detail: "Paste it into any AI assistant" },
};

async function pickAssistant(): Promise<Assistant | undefined> {
  const configured = vscode.workspace.getConfiguration("drylake").get<string>("fix.assistant", "ask");
  if (configured !== "ask" && configured in LABELS) return configured as Assistant;
  const inCursor = /cursor/i.test(vscode.env.appName);
  const order: Assistant[] = inCursor ? ["cursor", "claude-code", "hermes", "clipboard"] : ["claude-code", "copilot", "hermes", "clipboard"];
  const picked = await vscode.window.showQuickPick(
    order.map((a) => ({ ...LABELS[a], id: a })),
    { title: "Fix with your AI", placeHolder: "Which assistant should get the fix prompt? (Set drylake.fix.assistant to skip this question.)" },
  );
  return picked?.id;
}

async function writePromptFile(finding: Finding, prompt: string): Promise<vscode.Uri | undefined> {
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (!folder) return undefined;
  const dir = vscode.Uri.joinPath(folder.uri, ".drylake", "fix-prompts");
  await vscode.workspace.fs.createDirectory(dir);
  // Keep prompts out of git.
  const ignore = vscode.Uri.joinPath(folder.uri, ".drylake", ".gitignore");
  try {
    await vscode.workspace.fs.stat(ignore);
  } catch {
    await vscode.workspace.fs.writeFile(ignore, Buffer.from("*\n"));
  }
  const file = vscode.Uri.joinPath(dir, `${slugFor(finding)}.md`);
  await vscode.workspace.fs.writeFile(file, Buffer.from(prompt, "utf8"));
  return file;
}

export async function fixWithMyAi(finding: Finding): Promise<boolean> {
  const assistant = await pickAssistant();
  if (!assistant) return false;
  const context = finding.fixable ? await loadContext(finding) : undefined;
  const prompt = buildFixPrompt(finding, context ? { startLine: context.startLine, endLine: context.endLine, code: context.code, language: context.language } : undefined);

  switch (assistant) {
    case "claude-code": {
      const file = await writePromptFile(finding, prompt);
      if (!file) {
        await vscode.env.clipboard.writeText(prompt);
        void vscode.window.showInformationMessage("Open a folder to hand fixes to Claude Code. The prompt is on your clipboard.");
        return true;
      }
      const rel = vscode.workspace.asRelativePath(file, false).replace(/\\/g, "/");
      const terminal = vscode.window.terminals.find((t) => t.name === "DryLake → Claude") ?? vscode.window.createTerminal({ name: "DryLake → Claude", cwd: vscode.workspace.workspaceFolders?.[0]?.uri });
      terminal.show();
      terminal.sendText(`claude "Read ${rel} and fix the security issue it describes. Make the smallest safe change and show me the diff."`);
      return true;
    }
    case "hermes": {
      // Interactive Hermes keeps its approval prompts (one-shot `hermes -z` would skip them).
      await vscode.env.clipboard.writeText(prompt);
      const terminal = vscode.window.terminals.find((t) => t.name === "DryLake → Hermes") ?? vscode.window.createTerminal({ name: "DryLake → Hermes", cwd: vscode.workspace.workspaceFolders?.[0]?.uri });
      terminal.show();
      terminal.sendText(vscode.workspace.getConfiguration("drylake").get<string>("agent.hermesCommand", "hermes"));
      void vscode.window.showInformationMessage("Hermes is starting. The fix prompt is on your clipboard: paste it into Hermes (secrets are redacted).");
      return true;
    }
    case "copilot": {
      try {
        await vscode.commands.executeCommand("workbench.action.chat.open", { query: prompt, mode: "agent" });
        return true;
      } catch {
        await vscode.env.clipboard.writeText(prompt);
        void vscode.window.showInformationMessage("Copilot Chat is not available. The fix prompt is on your clipboard.");
        return true;
      }
    }
    case "cursor": {
      await vscode.env.clipboard.writeText(prompt);
      for (const cmd of ["composer.newAgentChat", "aichat.newchataction", "workbench.action.chat.open"]) {
        try {
          await vscode.commands.executeCommand(cmd);
          break;
        } catch {
          /* try next */
        }
      }
      void vscode.window.showInformationMessage("Fix prompt copied. Paste it into the chat (Ctrl/Cmd+V) and send.");
      return true;
    }
    case "clipboard":
      await vscode.env.clipboard.writeText(prompt);
      void vscode.window.showInformationMessage("Fix prompt copied to the clipboard. Secrets are redacted.");
      return true;
  }
}

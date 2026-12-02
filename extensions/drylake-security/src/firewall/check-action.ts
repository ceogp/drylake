import type { Severity } from "../core/findings";
import { type Action, evaluate } from "./policy";

export type ActionCheck = { decision: Action; message?: string; rule?: string; severity?: Severity; title?: string; reason?: string; instruction?: string };

/** MCP tool form of the firewall: lets any agent (Cursor, Copilot, Cline, Hermes…) ask before acting. */
export function checkAction(args: Record<string, unknown>): ActionCheck {
  const s = (k: string) => (typeof args[k] === "string" ? (args[k] as string) : "");
  const tool = s("tool") || (s("url") ? "WebFetch" : s("content") ? "Write" : s("file_path") && !s("command") ? "Read" : "Bash");
  const input = tool === "Bash" ? { command: s("command") } : tool === "WebFetch" ? { url: s("url") } : { file_path: s("file_path"), content: s("content"), new_string: s("content") };
  const v = evaluate({ tool, input });
  return {
    decision: v.action,
    ...(v.action === "allow"
      ? { message: "No firewall rule matched. Use normal judgment." }
      : { rule: v.ruleId, severity: v.severity, title: v.title, reason: v.detail, instruction: v.action === "deny" ? "Do not do this. Do not try a different way to do the same thing. Tell the user what you were about to do and why it was blocked." : "Ask the user for explicit approval before doing this." }),
  };
}

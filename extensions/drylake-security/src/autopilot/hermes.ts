import os from "node:os";
import path from "node:path";

/** ~/.hermes/config.yaml (Hermes Agent by Nous Research). */
export function hermesConfigPath(home = os.homedir()) {
  return path.join(home, ".hermes", "config.yaml");
}

const q = (s: string) => JSON.stringify(s); // JSON strings are valid YAML scalars

/**
 * Adds DryLake under `mcp_servers:` in a Hermes config.yaml without disturbing anything else.
 * Hermes format: mcp_servers is a map keyed by server name with command / args / env.
 * Returns the new text, or undefined when DryLake is already configured.
 */
export function addDryLakeToHermesConfig(text: string, server: { command: string; args: string[]; env?: Record<string, string> }): string | undefined {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const keyIdx = lines.findIndex((l) => /^mcp_servers:\s*(#.*)?$/.test(l));
  const block = (indent: string) => [
    `${indent}drylake:`,
    `${indent}  command: ${q(server.command)}`,
    `${indent}  args: [${server.args.map(q).join(", ")}]`,
    ...(server.env && Object.keys(server.env).length
      ? [`${indent}  env:`, ...Object.entries(server.env).map(([k, v]) => `${indent}    ${k}: ${q(v)}`)]
      : []),
  ];
  if (keyIdx < 0) {
    if (/^mcp_servers:\s*\{\s*\}\s*$/m.test(text)) {
      return text.replace(/^mcp_servers:\s*\{\s*\}\s*$/m, ["mcp_servers:", ...block("  ")].join("\n"));
    }
    const base = text.length && !text.endsWith("\n") ? `${text}\n` : text;
    return `${base}${base.trim() ? "\n" : ""}mcp_servers:\n${block("  ").join("\n")}\n`;
  }
  // Find the child indent and whether DryLake is already there.
  let indent = "  ";
  for (let i = keyIdx + 1; i < lines.length; i++) {
    const l = lines[i];
    if (!l.trim() || l.trim().startsWith("#")) continue;
    const m = /^(\s+)\S/.exec(l);
    if (!m) break; // next top-level key
    indent = m[1];
    break;
  }
  for (let i = keyIdx + 1; i < lines.length; i++) {
    const l = lines[i];
    if (l.trim() && !/^\s/.test(l)) break;
    if (new RegExp(`^${indent}drylake:\\s*$`).test(l)) return undefined;
  }
  lines.splice(keyIdx + 1, 0, ...block(indent));
  return lines.join("\n");
}

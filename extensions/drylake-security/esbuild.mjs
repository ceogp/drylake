import * as esbuild from "esbuild";

const watch = process.argv.includes("--watch");

// Standalone DryLake MCP server (stdio) for Hermes Agent, Claude Code, Cursor and other MCP clients.
await esbuild.build({
  entryPoints: ["src/mcp-server/server.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  outfile: "dist/mcp-server.js",
  target: "node20",
  logLevel: "warning",
});

const context = await esbuild.context({
  entryPoints: ["src/extension.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  outfile: "dist/extension.js",
  external: ["vscode"],
  sourcemap: true,
  target: "node20",
  logLevel: "info"
});

if (watch) {
  await context.watch();
} else {
  await context.rebuild();
  await context.dispose();
}

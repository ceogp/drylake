"use client";

import { useState, useTransition } from "react";

import { createMcpKeyAction } from "./actions";

const ENDPOINT = "https://drylake.xupracorp.com/api/mcp";

function Block({ title, text }: { title: string; text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="rounded-lg border border-zinc-800 bg-black">
      <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-2">
        <span className="font-mono text-xs uppercase tracking-[0.14em] text-zinc-500">{title}</span>
        <button
          className="rounded border border-zinc-700 px-2 py-1 text-xs text-zinc-200 hover:border-emerald-400"
          onClick={() => { void navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
          type="button"
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="overflow-x-auto px-4 py-3 font-mono text-xs leading-6 text-zinc-300">{text}</pre>
    </div>
  );
}

export function KeyCreator() {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ key: string; expiresAt: string } | { error: string } | null>(null);
  const key = result && "key" in result ? result.key : "";
  return (
    <div className="space-y-5">
      <button
        className="rounded-md bg-emerald-400 px-5 py-3 text-sm font-semibold text-zinc-950 hover:bg-emerald-300 disabled:opacity-60"
        disabled={pending}
        onClick={() => start(async () => setResult(await createMcpKeyAction()))}
        type="button"
      >
        {pending ? "Creating…" : key ? "Create another key" : "Create API key"}
      </button>
      {result && "error" in result ? <p className="text-sm text-rose-300">{result.error}</p> : null}
      {key ? (
        <div className="space-y-4">
          <p className="text-sm text-amber-200">
            Copy this key now. It is shown only once and is valid until {new Date((result as { expiresAt: string }).expiresAt).toLocaleDateString()}.
            Treat it like a password.
          </p>
          <Block title="API key" text={key} />
          <Block title="Hermes Agent · ~/.hermes/config.yaml" text={`mcp_servers:\n  drylake:\n    url: "${ENDPOINT}"\n    headers:\n      Authorization: "Bearer ${key}"`} />
          <Block title="Claude Code" text={`claude mcp add --transport http drylake ${ENDPOINT} --header "Authorization: Bearer ${key}"`} />
          <Block title="Cursor · ~/.cursor/mcp.json" text={JSON.stringify({ mcpServers: { drylake: { url: ENDPOINT, headers: { Authorization: `Bearer ${key}` } } } }, null, 2)} />
        </div>
      ) : null}
    </div>
  );
}

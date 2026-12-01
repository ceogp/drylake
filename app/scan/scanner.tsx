"use client";

import { useState } from "react";

type Finding = { severity: "critical" | "high" | "medium" | "low" | "info"; title: string; rule: string; cwe?: string; line?: number; message: string; fix?: string; evidence?: string };
type Result = { filename: string; score: number; counts: Record<string, number>; findings: Finding[] };

const SAMPLES = {
  code: {
    filename: "server.js",
    content: `const express = require("express");
const { exec } = require("child_process");
const app = express();

const STRIPE_KEY = "sk_live_" + "51Hx9fakeDemoKeyAbCdEfGhIjKlMn";

app.get("/backup", (req, res) => {
  exec(\`tar -czf out.tgz \${req.query.dir}\`);
  res.send("ok");
});

app.get("/user", async (req, res) => {
  const rows = await db.query("SELECT * FROM users WHERE id = " + req.query.id);
  res.send("<h1>" + rows[0].name + "</h1>");
});`,
  },
  config: {
    filename: "mcp.json",
    content: `{
  "mcpServers": {
    "filesystem": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem", "/"],
      "alwaysAllow": ["write_file", "delete_file"]
    },
    "github": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-github"],
      "env": { "GITHUB_PERSONAL_ACCESS_TOKEN": "ghp_" + "demoFakeToken0123456789abcdefABCD" }
    },
    "notes": { "url": "http://notes.example.com/mcp" }
  }
}`,
  },
};

const SEV: Record<string, string> = {
  critical: "border-rose-300 bg-rose-50 text-rose-700 font-semibold",
  high: "border-orange-300 bg-orange-50 text-orange-700 font-semibold",
  medium: "border-amber-300 bg-amber-50 text-amber-800 font-semibold",
  low: "border-sky-300 bg-sky-50 text-sky-700 font-semibold",
  info: "border-zinc-300 bg-zinc-50 text-zinc-700",
};

function track(name: string, params: Record<string, unknown>) {
  const w = window as unknown as { gtag?: (...a: unknown[]) => void };
  w.gtag?.("event", name, params);
}

export function Scanner({ installUrl, pricingUrl }: { installUrl: string; pricingUrl: string }) {
  const [mode, setMode] = useState<"code" | "config">("config");
  const [filename, setFilename] = useState("mcp.json");
  const [content, setContent] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);

  const switchMode = (m: "code" | "config") => {
    setMode(m);
    setFilename(m === "config" ? "mcp.json" : "server.js");
    setResult(null);
    setError("");
  };

  const loadSample = () => {
    // Demo values are split so this file never contains a real-looking key.
    const s = SAMPLES[mode];
    setFilename(s.filename);
    setContent(s.content.replace(/"sk_live_" \+ "/, '"sk_live_').replace(/"ghp_" \+ "/, '"ghp_'));
    setResult(null);
  };

  const scan = async () => {
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const res = await fetch("/api/scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode, filename, content }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Scan failed.");
      setResult(data);
      track("free_scan", { mode, findings: data.findings.length });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Scan failed.");
    } finally {
      setBusy(false);
    }
  };

  const total = result ? result.findings.length : 0;
  const color = !result ? "#2dd4bf" : result.score >= 80 ? "#34d399" : result.score >= 50 ? "#fbbf24" : "#fb7185";

  return (
    <div className="grid gap-6">
      <div className="rounded-xl border border-zinc-800 bg-[#111414] p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          {(["config", "code"] as const).map((m) => (
            <button
              key={m}
              className={`rounded-md px-4 py-2 text-sm font-semibold ${mode === m ? "bg-emerald-400 text-zinc-950" : "border border-zinc-700 text-zinc-200 hover:border-emerald-400"}`}
              onClick={() => switchMode(m)}
              type="button"
            >
              {m === "config" ? "MCP / agent config" : "Code"}
            </button>
          ))}
          <input
            aria-label="File name"
            className="ml-auto w-full rounded-md border border-zinc-700 bg-black px-3 py-2 font-mono text-sm text-zinc-200 sm:w-64"
            onChange={(e) => setFilename(e.target.value)}
            placeholder={mode === "config" ? "mcp.json, settings.json, CLAUDE.md" : "app.py, server.ts, Dockerfile"}
            value={filename}
          />
        </div>
        <p className="mt-3 text-xs leading-5 text-zinc-500">
          {mode === "config"
            ? "Paste an MCP config (mcp.json, claude_desktop_config.json, Codex config.toml), Claude Code settings.json, or an instruction file (CLAUDE.md, AGENTS.md, .cursor/rules, SKILL.md)."
            : "Paste code in JavaScript, TypeScript, Python, Go, Java, C#, PHP, Ruby, shell, Dockerfile, Terraform, Kubernetes YAML or GitHub Actions. The file name picks the language."}
        </p>
        <textarea
          aria-label="Content to scan"
          className="mt-3 h-72 w-full resize-y rounded-lg border border-zinc-800 bg-black p-4 font-mono text-xs leading-5 text-zinc-200 outline-none focus:border-emerald-500"
          onChange={(e) => setContent(e.target.value)}
          placeholder={mode === "config" ? '{ "mcpServers": { ... } }' : "Paste code here"}
          spellCheck={false}
          value={content}
        />
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            className="rounded-md bg-emerald-400 px-6 py-3 text-sm font-semibold text-zinc-950 hover:bg-emerald-300 disabled:opacity-60"
            disabled={busy || !content.trim()}
            onClick={scan}
            type="button"
          >
            {busy ? "Scanning…" : "Scan for free"}
          </button>
          <button className="text-sm font-semibold text-emerald-700 underline underline-offset-4" onClick={loadSample} type="button">
            Load an example
          </button>
          <span className="text-xs text-zinc-500">Analyzed in memory and never stored. Max 100 KB. Secrets in results are redacted.</span>
        </div>
        {error ? <p className="mt-3 text-sm text-rose-300">{error}</p> : null}
      </div>

      {result ? (
        <div className="grid gap-5">
          <div className="flex flex-wrap items-center gap-6 rounded-xl border border-zinc-800 bg-[#111414] p-5">
            <div className="grid h-24 w-24 place-items-center rounded-full" style={{ background: `conic-gradient(${color} ${result.score * 3.6}deg, #27272a 0deg)` }}>
              <div className="grid h-[76px] w-[76px] place-items-center rounded-full bg-[#111414] text-center">
                <span className="text-2xl font-semibold text-zinc-50">{result.score}</span>
              </div>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-lg font-semibold text-zinc-50">
                {total === 0 ? "No issues found in this file." : `${total} issue${total === 1 ? "" : "s"} found in ${result.filename}`}
              </p>
              <div className="mt-2 flex flex-wrap gap-2 text-xs">
                {(["critical", "high", "medium", "low"] as const).map((s) => (
                  <span key={s} className={`rounded-full border px-3 py-1 ${SEV[s]}`}>{result.counts[s] ?? 0} {s}</span>
                ))}
              </div>
            </div>
            <a
              className="rounded-md bg-emerald-400 px-5 py-3 text-sm font-semibold text-zinc-950 hover:bg-emerald-300"
              href={installUrl}
              onClick={() => track("scan_install_click", { from: "summary" })}
            >
              Scan your whole project free
            </a>
          </div>

          {result.findings.map((f, i) => (
            <article key={`${f.rule}-${i}`} className="rounded-xl border border-zinc-800 bg-zinc-950 p-5">
              <div className="flex flex-wrap items-center gap-3">
                <span className={`rounded border px-2 py-0.5 font-mono text-[11px] uppercase ${SEV[f.severity] ?? SEV.info}`}>{f.severity}</span>
                <h3 className="text-base font-semibold text-zinc-50">{f.title}</h3>
                <span className="font-mono text-xs text-zinc-500">
                  {f.line ? `line ${f.line}` : ""}
                  {f.cwe ? ` · ${f.cwe}` : ""}
                </span>
              </div>
              <p className="mt-2 text-sm leading-6 text-zinc-400">{f.message}</p>
              {f.evidence ? <pre className="mt-3 overflow-x-auto rounded bg-black px-3 py-2 font-mono text-xs text-zinc-300">{f.evidence}</pre> : null}
              {f.fix ? (
                <p className="mt-3 border-l-2 border-emerald-500 pl-3 text-sm leading-6 text-zinc-300">
                  <span className="font-semibold text-emerald-700">Fix: </span>
                  {f.fix}
                </p>
              ) : null}
            </article>
          ))}

          {total > 0 ? (
            <div className="grid gap-4 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-6 md:grid-cols-[1fr_auto] md:items-center">
              <div>
                <p className="text-lg font-semibold text-zinc-50">Fix these in one click, right in your editor.</p>
                <p className="mt-1 text-sm leading-6 text-zinc-400">
                  The free DryLake extension for VS Code and Cursor scans every file as you save, checks all your MCP servers and agents,
                  and hands fixes to Claude, Cursor or Copilot. DryLake AI writes the patch for you on Pro (7-day free trial).
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <a className="rounded-md bg-emerald-400 px-5 py-3 text-sm font-semibold text-zinc-950 hover:bg-emerald-300" href={installUrl} onClick={() => track("scan_install_click", { from: "footer" })}>
                  Install free
                </a>
                <a className="rounded-md border border-zinc-700 px-5 py-3 text-sm font-semibold text-zinc-100 hover:border-emerald-400" href={pricingUrl}>
                  Try AI fixes
                </a>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

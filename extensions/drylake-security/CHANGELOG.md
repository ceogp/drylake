# Changelog

## 1.1.2

- Cleaner Marketplace page: plain headings without emoji.

## 1.1.1

- Marketplace listing: categories now Linters, Machine Learning, AI, Testing, and Programming Languages, chosen from Marketplace traffic data. The keywords now cover the languages and infrastructure DryLake scans.

## 1.1.0: DryLake learns from you

- **Learning engine.** Every fix, ignore, approval, and agent review teaches DryLake:
  - It hides rules that are noise for you in a folder, with undo.
  - It ranks findings by what you actually fix.
  - It detects fixes from your saves.
  - It flags bugs that **come back** after you fixed them.
  - Learning stays local in `~/.drylake/learning.json`.
- **Always-on agent.** A continuous background agent, available to registered users:
  - It watches saves and MCP and agent configs, and re-scans on a timer.
  - A **local LLM** (Ollama, LM Studio, llama.cpp; Hermes 3 recommended) triages each new finding using your past decisions and drafts fixes into an inbox.
  - It only uses local or private-network models, and every fix is shown as a diff first.
- **DryLake MCP server** for Hermes Agent, Claude Code, and Cursor. It exposes `drylake_check_code`, `drylake_scan_code`, `drylake_scan_mcp`, and `drylake_scan_agents`, and requires a registered account. One command connects it.
- **Hermes Agent** is now an option in *Fix with my AI*.

## 1.0.2

- Fix: sign-in against drylake.xupracorp.com. The server returns the access token as an object, and 1.0.1 failed to read it.

## 1.0.1

- Clearer Marketplace listing: a 3-step quick start, a narrated demo video, and an FAQ.
- Verified end-to-end in a real VS Code instance: sign-in, all three scans, live MCP inspection with rug-pull detection, Seal, both fix modes, plan gating, the audit log, and report export.
- Support links now point to xupracorp.com/contact.

## 1.0.0

A rebuilt DryLake, organized into three tabs.

- **Code Review:** 60+ security rules across 12 languages and config formats. Runs on the workspace, on changed files, on the current file, or on save, with inline diagnostics and quick fixes.
- **MCP Security:** server discovery for VS Code, Cursor, Claude Code, Claude Desktop, Windsurf, Codex, Gemini CLI and Cline. Flags unpinned packages, plaintext keys, missing auth, whole-disk access and auto-approve. Live tool inspection checks descriptions for tool poisoning and shadowing, and tool pinning catches rug pulls.
- **Agent Security:** Claude Code bypass mode, broad allow rules and network hooks; Codex no-sandbox and never-ask; Copilot auto-approve; injection and invisible Unicode in instruction files and skills. Seal, the six-area score, extension access, deploy surface and the connection map carry over from 0.7.
- **Fix with my AI (Free):** redacted fix prompts for Claude Code, Cursor or Copilot.
- **Fix with DryLake AI (Pro, $10/mo):** AI patch with a diff preview, applied only on approval.
- **Enterprise ($40/mo):** organization audit log with CSV/JSON export, and Agent ID owners and approvals per MCP server.
- A free account is now required before any scan, Seal or audit. The scheduled audit timer is off by default and only runs when you are signed in.

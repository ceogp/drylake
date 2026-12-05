# Changelog

## 1.3.1: Built quantum-safe

- **Post-quantum connections.** The extension and its MCP server now connect to DryLake with hybrid ML-KEM-768 + X25519 key exchange (NIST FIPS 203). It stays secure even if elliptic curves are broken. The dashboard shows "Post-quantum connection" when it is active. Older runtimes and networks with a proxy fall back to standard TLS.
- **SSL 2.0/3.0 detection** in nginx, Apache, Node, Python, Java, Go and .NET configs. Disabled entries such as `-SSLv3` are ignored.
- Better Marketplace and Open VSX search keywords for encryption, RSA, ECC, TLS/SSL, OpenSSL and JWT.

## 1.3.0: Quantum-Safe Crypto Check

- **New: Quantum-Safe Crypto Check.** Finds cryptography a large quantum computer breaks, and crypto that is broken already:
  - RSA encryption and key generation; ECDH, X25519 and Diffie-Hellman key exchange
  - ECDSA, Ed25519, DSA and RSA signatures; JWTs signed with RS/ES/PS algorithms; SSH keys
  - RSA keys under 2048 bits, private keys in the repo, DES/3DES/RC4, AES-ECB, MD5/SHA-1, TLS 1.0/1.1
  - Post-quantum algorithms already in use (ML-KEM, ML-DSA, SLH-DSA, hybrid X25519MLKEM768)
- An algorithm inventory, a readiness verdict and every location, across 14 languages plus TLS configs and key files.
- Low noise: comments are skipped; test code, test-fixture keys and hybrid X25519 + ML-KEM files are ranked lower; git-ignored key files are labeled as local.
- MCP: new tool `drylake_quantum_check`.
- The pre-launch app check is now called **App Security Check**. Its MCP tool is now `drylake_app_security_check`; the old name still works.
- New name: **DryLake: Quantum-Safe Crypto Scanner**.

## 1.2.1

- Marketplace page: 1-minute video of the Agentic Firewall stopping a prompt-injection attack.

## 1.2.0: Agentic Firewall and App Security Check

- **Agentic Firewall for Claude Code and Codex.** One click installs DryLake as a `PreToolUse` hook. Every command, file edit, web fetch and MCP call is checked before the agent runs it. Each check takes about 50 ms, runs on your machine, and makes no network calls.
  - **Blocks:** destructive deletes, sending credentials or `.env` secrets to the network, reading private keys, reverse shells, crypto miners, turning off OS security, hardcoding live API keys, writing prompt injection into `CLAUDE.md` / `AGENTS.md`, and agents switching off their own permissions.
  - **Asks first:** force-push, `git reset --hard`, publishing, production deploys, cloud and database destroys, `sudo`, and reading `.env`.
  - **Catches hijacks:** prompt injection in web pages, files, command output and MCP results is flagged, and the agent is told not to follow it.
  - **Controls:** live alerts, an activity log, Monitor mode, "Always allow" per rule, and a safe test.
  - **Enterprise:** blocks and hijack attempts go to the organization audit log.
- **App Security Check.** A score out of 100 and a "ship it / do not ship" verdict for AI-built apps. It checks:
  - Supabase Row Level Security and `using (true)` policies
  - Service-role keys in frontend code
  - Secrets in `NEXT_PUBLIC_` / `VITE_` variables
  - `.env` files not in `.gitignore`
  - AI keys in the browser
  - Unverified Stripe webhooks
  - API routes with no login check
  - Open Firebase rules, wildcard CORS with credentials, and TLS checks turned off
  - A README badge for passing projects.
- **MCP:** new tools `drylake_check_command` (agentic firewall for any agent) and the app check tool (now `drylake_app_security_check`).
- New name: **DryLake: Agentic Firewall and App Security Check for Codex and Claude**.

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

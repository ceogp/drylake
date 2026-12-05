# DryLake: Quantum-Safe Crypto Scanner

[![Version](https://vsmarketplacebadges.dev/version-short/xupracorp.drylake.svg)](https://marketplace.visualstudio.com/items?itemName=xupracorp.drylake)
[![Installs](https://vsmarketplacebadges.dev/installs-short/xupracorp.drylake.svg)](https://marketplace.visualstudio.com/items?itemName=xupracorp.drylake)
[![Rating](https://vsmarketplacebadges.dev/rating-short/xupracorp.drylake.svg)](https://marketplace.visualstudio.com/items?itemName=xupracorp.drylake&ssr=false#review-details)

**A large quantum computer will break RSA, elliptic-curve (ECDSA, ECDH, Ed25519) and Diffie-Hellman cryptography.** Anything encrypted with them today can be recorded now and decrypted later ("harvest now, decrypt later"). NIST plans to deprecate these algorithms in 2030 and disallow them in 2035.

**Do you know where your code uses them?** DryLake finds every place, in one click.

Free with a DryLake account. Works in VS Code, Cursor, and Windsurf. Your code never leaves your machine.

**Built quantum-safe.** DryLake runs on the post-quantum cryptography it recommends:

- **Post-quantum connections.** The extension and the website connect to DryLake with hybrid **ML-KEM-768 + X25519** key exchange (NIST FIPS 203). It stays secure even if elliptic curves are broken, because an attacker would have to break both. The dashboard shows **Post-quantum connection** when it is active.
- **Quantum-resistant secret vault.** Secrets you seal are encrypted with AES-256-GCM, which NIST considers safe against quantum computers.
- **Local scans.** Your code is scanned on your machine, so it isn't uploaded. Pro AI fixes send only a small redacted snippet, over the same post-quantum connection.

![DryLake Quantum-Safe Check: every RSA and ECC use in your code, and results on real open-source projects](https://drylake.xupracorp.com/drylake/drylake-quantum.gif)

### [Watch the 1-minute video](https://drylake.xupracorp.com/drylake/drylake-quantum.mp4)

## Quantum-Safe Crypto Check

Run **DryLake: Quantum-Safe Crypto Check** on any project. You get:

- **An algorithm inventory:** every RSA, ECC, Diffie-Hellman and post-quantum use, counted by file.
- **A verdict:** from "Quantum-ready" to "Exposed to harvest-now, decrypt-later" to "Broken today".
- **Every location**, with the line of code, why it matters and what to move to (ML-KEM / FIPS 203, ML-DSA / FIPS 204, SLH-DSA / FIPS 205).

| Severity | What DryLake finds |
|---|---|
| **Broken today** | RSA keys under 2048 bits, private keys committed to the repo |
| **High** | RSA encryption and key generation, ECDH / X25519 / Diffie-Hellman key exchange (harvest now, decrypt later), DES / 3DES / RC4, AES-ECB, SSL 3.0, TLS 1.0 / 1.1 |
| **Medium** | ECDSA, Ed25519, DSA and RSA signatures; JWTs signed with RS256, ES256 or PS256 |
| **Low** | SSH keys, MD5 and SHA-1 |
| **Good** | ML-KEM, ML-DSA, SLH-DSA, Kyber, Dilithium, hybrid X25519MLKEM768 already in use |

**Languages:** JavaScript, TypeScript, Python, Java, Kotlin, Go, C#, Rust, C, C++, Ruby, PHP, Swift, Dart, plus nginx, Apache and other TLS configs and key files. It recognizes Node `crypto`, WebCrypto, `cryptography`, PyCryptodome, JCA, Go `crypto/*`, .NET, OpenSSL, libsodium, `elliptic`, `node-forge`, `jsonwebtoken` and more.

Comments and documentation are skipped. Findings in test code, test-fixture keys and hybrid X25519 + ML-KEM setups are ranked lower, so the results show the crypto that actually runs.

![Quantum-Safe Crypto Check in VS Code](https://drylake.xupracorp.com/drylake/screens/quantum-card.png)

**Tested on real code.** On the public source of Mastodon, Supabase Auth, paramiko and node-jsonwebtoken, each scan took under a second. It mapped each project's RSA, ECC and JWT use, and it recognized where Mastodon (ML-DSA) and paramiko (hybrid ML-KEM) have already started moving to post-quantum algorithms.

> Agents can run it too: the DryLake MCP server has a `drylake_quantum_check` tool.

## Agentic Firewall for Claude Code and Codex

![DryLake blocks a prompt-injection attack before the agent runs it](https://drylake.xupracorp.com/drylake/drylake-firewall.gif)

[Watch the 1-minute video](https://drylake.xupracorp.com/drylake/drylake-firewall.mp4)

One click (**DryLake: Agentic Firewall: Protect Claude Code & Codex**) installs DryLake as a `PreToolUse` hook in Claude Code and Codex. From then on, every tool call goes through DryLake first. Each check takes about 50 ms and runs entirely on your machine.

| Blocked | Asks you first | Caught after the fact |
|---|---|---|
| `rm -rf ~`, `rm -rf /`, disk formatting | `git push --force`, `git reset --hard` | Prompt injection in web pages, files, command output, and MCP results: the agent is told not to follow it |
| Sending `~/.ssh`, `~/.aws`, or `.env` secrets to the network | `npm publish`, production deploys | |
| Reading private keys and cloud credentials | `terraform destroy`, `DROP TABLE`, `kubectl delete` | |
| Reverse shells, crypto miners, turning off antivirus | `sudo`, `chmod 777`, cron jobs and startup items | |
| Hardcoding live API keys into source files | Reading `.env` files | |
| Writing prompt injection into `CLAUDE.md` / `AGENTS.md` | Editing agent or MCP configs | |
| An agent switching off its own permissions (`--dangerously-skip-permissions`, `bypassPermissions`) | `curl \| bash` from official installers | |
| Data sent to webhook.site, ngrok, pastebin, and similar | Raw-IP downloads | |

- **Sees what the agent sees.** Claude Code's `Bash`, `Read`, `Write`, `Edit`, `WebFetch`, and MCP tools; Codex's shell commands and `apply_patch`.
- **Tells the agent why.** A blocked agent gets a plain reason, and is told not to look for a workaround but to ask you.
- **Live alerts and an activity log.** You get a VS Code notification when something is blocked, plus a log of every decision. Secrets are redacted before anything is written.
- **Monitor mode.** Log what *would* be blocked without stopping anything, so you can try it on a real project first.
- **Always allow.** Turn off any rule that gets in your way with one click, and undo it later.
- **Enterprise:** every block and every hijack attempt goes to your organization's audit log.
- **Safe test.** **Agentic Firewall: Run Safe Test** shows exactly what an agent sees when it tries `rm -rf ~`. Nothing is executed.

> Requires Node.js 18+ on your PATH, because agents run the hook with `node`. Restart open agent sessions after turning the firewall on. Codex asks you to approve the new hook once.

## App Security Check: is my AI-built app safe to ship?

Run **DryLake: App Security Check** on any project built with Claude, Codex, Cursor, Lovable, Bolt, or v0. You get a score out of 100, a verdict ("Ship it" to "Do not ship yet"), and a fix for each problem.

| Check | Why it matters |
|---|---|
| Supabase tables without Row Level Security | Anyone with your public anon key can read and change every row. This is the #1 cause of AI-built app breaches. |
| `using (true)` policies on update/delete | Turns RLS off for that action, so users can edit each other's data. |
| Supabase **service-role** key in frontend code or in a `NEXT_PUBLIC_` variable | It skips every security rule, so anyone can read or wipe the database. |
| Secrets in `NEXT_PUBLIC_` / `VITE_` / `EXPO_PUBLIC_` variables | These are bundled into your website for anyone to read. |
| `.env` not in `.gitignore` | Your keys get committed and scraped from GitHub within minutes. |
| OpenAI/Anthropic keys in the browser (`dangerouslyAllowBrowser`) | Someone runs up your AI bill. |
| Stripe webhooks without signature verification | Anyone can fake a "payment succeeded" event. |
| API routes that change data with no login check | Anyone who finds the URL can create, change, or delete data. |
| Open Firebase rules and test mode | `if true` means no login is needed. |
| Wildcard CORS with credentials, TLS checks turned off | Other sites can act as your users, and traffic can be read and changed. |

Each finding has **Fix with my AI** (free: sends a redacted prompt to Claude Code, Codex, Cursor, or Copilot) and **AI Fix** (Pro). Score 90 or more? **Copy README badge** and show it off.

Prefer the browser? Sign in to the [online scanner](https://drylake.xupracorp.com/scan) with the same free account and paste code, a TLS config, a migration or a command.

## Quick start

1. **Install:** `code --install-extension xupracorp.drylake`. Cursor and Windsurf install from Open VSX: search "DryLake".
2. **Create a free account:** click the DryLake icon in the activity bar, then **Create free account**.
3. Open your project and click **Run Quantum-Safe Check** (or run **DryLake: Quantum-Safe Crypto Check** from the Command Palette). **Scan everything** also reviews your code, MCP servers, and agent settings.

### [Watch the 3-minute narrated demo (real VS Code session)](https://drylake.xupracorp.com/drylake/drylake-demo.mp4)

---

## It improves every time you use it

DryLake learns from every decision you make: each fix, ignore, approval, and agent review.

- **Learns your noise.** Dismiss the same rule twice in a folder, and DryLake hides it there from then on. One click undoes it.
- **Ranks what you actually fix.** Findings you act on move to the top.
- **Learns fixes on its own.** When a finding disappears after you edit and save, DryLake counts it as fixed.
- **Catches regressions.** A bug you fixed that comes back is flagged **CAME BACK**.
- **Teaches the AI.** Your past decisions are given to the agent as examples, so its reviews match how you work.
- **Stays on your machine.** Learning data lives in `~/.drylake/learning.json`, shared by the extension and the DryLake MCP server.

## Always-on agent with local LLMs (Ollama, LM Studio, Hermes 3)

Turn on the **DryLake Agent** and it runs continuously while you code. It watches your saves and your MCP and agent configs, and re-scans in the background. Your **local model** reviews each new finding (real or false positive) and drafts a fix that you approve in an inbox.

- **One-click setup:** run **DryLake: Set Up Local AI Agent**. It finds Ollama, LM Studio, or llama.cpp. Recommended model: Nous Research's **Hermes 3** (`ollama pull hermes3`).
- **Code never leaves your network:** the agent only talks to models on this machine or your private network.
- **Nothing changes without you:** every fix is shown as a diff first.

![DryLake agent inbox and learning](https://drylake.xupracorp.com/drylake/screens/agent-learning-card.png)

## Works with Hermes Agent, Claude Code, and Cursor (MCP)

**DryLake: Connect DryLake to Hermes Agent / Cursor / Claude Code** adds the DryLake MCP server to your agent. The agent can then call DryLake's tools itself:

| Tool | What your agent can do |
|---|---|
| `drylake_quantum_check` | Inventory quantum-vulnerable and broken crypto in a folder |
| `drylake_check_code` | Check code **before** writing it to disk |
| `drylake_scan_code` | Run a security review of a folder |
| `drylake_scan_mcp` | Audit every MCP server on the machine |
| `drylake_scan_agents` | Check Claude Code and Codex safety settings and instruction files |

Results use what DryLake has learned from you. All of this requires a free DryLake account.

## Plus: code review, MCP security and agent security

### Code Review
60+ security rules that run on your whole workspace, on just your Git changes, or on every save, with results inline and in the Problems panel.

| Area | Examples |
|---|---|
| Injection | SQL built with template strings/f-strings, `exec()` with interpolation, `shell=True`, `eval`, path traversal, SSRF, ReDoS |
| Secrets | AWS, GitHub, Stripe, OpenAI, Anthropic, Slack, Google keys, private keys, DB passwords in URLs (always redacted) |
| Crypto & auth | MD5/SHA-1, `Math.random()` tokens, JWT `none` / unverified decode, TLS checks disabled |
| Web | `innerHTML`, `dangerouslySetInnerHTML`, open redirects, wildcard CORS, insecure cookies |
| Deserialization | `pickle`, `yaml.load`, Java `ObjectInputStream`, PHP `unserialize` |
| CI/CD & IaC | GitHub Actions script injection, `pull_request_target`, unpinned actions, `curl \| sh`, privileged containers, `0.0.0.0/0` ingress |

JavaScript/TypeScript, Python, Go, Java/Kotlin, C#, PHP, Ruby, shell, Dockerfiles, YAML, Terraform.

![Code Review](https://drylake.xupracorp.com/drylake/screens/code-review-card.png)

### MCP Security
Every MCP server configured for **VS Code, Cursor, Claude Code, Claude Desktop, Windsurf, Codex, Gemini CLI, and Cline**, both user-level and per-project.

- **Inventory:** command or URL, transport, config file, what the server can touch (files, shell, network, cloud, payments).
- **Static checks:** unpinned `npx`/`uvx` packages and Docker images, API keys in plain text in `env`/headers/URL/args, remote servers with no sign-in or over plain HTTP, file servers given `/` or your home folder, `alwaysAllow` / `autoApprove` / `trust: true`, shell + network on one server, duplicate server names.
- **Live tool inspection:** start a server you already use (with your confirmation) and read its real tool list. DryLake checks every tool description for prompt injection, hidden `<IMPORTANT>` blocks, invisible Unicode, credential-file references, and instructions about *other* servers' tools (shadowing).
- **Tool pinning:** approve a server and DryLake fingerprints each tool's name, description, and schema. If a definition changes later (a "rug pull"), you get a **critical** alert.

![MCP Security](https://drylake.xupracorp.com/drylake/screens/mcp-security-card.png)

### Agent Security
- **Claude Code:** `bypassPermissions`, `Bash(*)` allow rules, `enableAllProjectMcpServers`, hooks that `curl` data out, secrets in `settings.json`.
- **Codex:** `approval_policy = "never"`, `sandbox_mode = "danger-full-access"`, sandbox network access (including profiles).
- **Copilot / VS Code agent:** `chat.tools.autoApprove`, wildcard terminal auto-approve.
- **Instruction files:** `CLAUDE.md`, `AGENTS.md`, `.cursor/rules`, Copilot instructions, and skills, checked for prompt injection and invisible characters.
- **Scripts** that launch agents with `--dangerously-skip-permissions` or `--yolo`.
- **Secrets in reach** of your agents, each with a **Seal** button. Seal moves the value into a local AES-256-GCM vault and replaces it with `${drylake:NAME}`.
- Extensions with broad access, deploy surface, the six-area score, and a connection map.

![Agent Security](https://drylake.xupracorp.com/drylake/screens/agent-security-card.png)

---

## Fixing

| | How it works | Plan |
|---|---|---|
| **Fix with my AI** | DryLake writes a precise fix prompt with secrets redacted and hands it to **Claude Code** (terminal), **Cursor** chat, or **GitHub Copilot** (agent mode), or copies it. | Free |
| **Fix with DryLake AI** | DryLake AI rewrites the lines around the finding. You see a **diff** and nothing changes until you click **Apply**. | Pro |

Quick fixes also appear in the editor's lightbulb menu on every DryLake squiggle.

---

## Plans

| | **Free** | **Pro · $10/mo · 7-day free trial** | **Enterprise · $40/mo** |
|---|:-:|:-:|:-:|
| Quantum-Safe Crypto Check + algorithm inventory | ✓ | ✓ | ✓ |
| Agentic Firewall for Claude Code & Codex | ✓ | ✓ | ✓ |
| App Security Check | ✓ | ✓ | ✓ |
| Code review, MCP & agent scans | ✓ | ✓ | ✓ |
| Live MCP tool inspection + pinning | ✓ | ✓ | ✓ |
| Fix with my AI · Seal secrets | ✓ | ✓ | ✓ |
| Fix with DryLake AI + diff preview | | ✓ | ✓ |
| Organization audit log + CSV/JSON export (including firewall blocks) | | | ✓ |
| Agent ID: owner and approval per MCP server | | | ✓ |

A free DryLake account is required to scan. [Pricing →](https://drylake.xupracorp.com/pricing)

---

## Privacy

- Scans run **locally** in your editor.
- The Agentic Firewall runs **on your machine** and makes no network calls. Its log stays in `~/.drylake/firewall/`, with secrets redacted.
- **Secret values are never displayed, logged, or uploaded.** Evidence is redacted (`sk_l••••`).
- DryLake AI fixes (Pro) send **only the lines around one finding**, with secrets replaced by `<REDACTED>`.
- Live MCP inspection only starts a server **after you confirm** and stops it as soon as the tool list arrives.
- The Enterprise audit log records **who did what to which rule**, never code.
- The optional audit timer (off by default) sends a redacted brief, with names, paths and severities only, to the Claude or Codex CLI already on your machine.

## Commands

`DryLake: Quantum-Safe Crypto Check` · `Agentic Firewall: Protect Claude Code & Codex` · `Agentic Firewall: Run Safe Test` · `Agentic Firewall: Show Activity Log` · `Agentic Firewall: Switch Enforce / Monitor Mode` · `App Security Check` · `Scan Everything` · `Review My Changes` · `Review Current File` · `Scan MCP Servers` · `Inspect MCP Server Tools` · `Scan Agent Security` · `Seal Secret` · `Export Report` · `Open Security Dashboard`

Silence a single line with `// drylake-ignore` (or `# drylake-ignore`), or the next line with `drylake-ignore-next-line`.

## Settings

| Setting | Default | |
|---|---|---|
| `drylake.review.onSave` | `true` | Re-check files on save |
| `drylake.review.exclude` | `[]` | Extra globs to skip |
| `drylake.fix.assistant` | `ask` | `claude-code`, `cursor`, `copilot`, or `clipboard` |
| `drylake.audit.interval` | `off` | `5m` / `10m` / `30m` / `1h` scheduled agent audit |
| `drylake.enterprise.auditLog` | `true` | Enterprise: send events to your org's audit log |

---

## FAQ

**Is quantum computing really a risk today?**
No quantum computer can break RSA or elliptic curves yet. The risk today is data recorded now and decrypted later, and the deadlines: NIST plans to deprecate RSA and ECC in 2030 and disallow them in 2035. Migrating takes years, and the first step is knowing where your code uses them.

**Does the Quantum-Safe Check fix the crypto for me?**
It finds and ranks every use, with the line of code and what to move to (ML-KEM, ML-DSA, SLH-DSA). **Fix with my AI** hands a finding to Claude Code, Cursor or Copilot, and **AI Fix** (Pro) writes the patch with a diff.

**What is an agentic firewall?**
Coding agents like Claude Code and Codex run shell commands, edit files, and fetch web pages on their own. An agentic firewall checks each of those actions before it happens, the way a network firewall checks traffic. DryLake blocks the dangerous ones (wiping your home folder, sending your keys somewhere, an agent switching off its own safety settings) and asks you about risky ones.

**Will the firewall slow my agent down or get in the way?**
Each check takes about 50 ms. Everyday commands (tests, builds, git commits, installs) pass silently. If a rule gets in your way, click **Always allow** on the alert, or use Monitor mode to only log.

**Does it work with Cursor, Copilot, or Cline agents?**
The firewall hooks into Claude Code (including the VS Code extension and CLI) and Codex, which have hook APIs. For other agents, use the DryLake MCP server: `drylake_check_command` lets any agent check a command before it runs it.

**What is the App Security Check?**
A pre-launch security check for apps built quickly with AI. It looks for the handful of mistakes that cause most breaches of AI-built apps (open Supabase tables, keys in the browser, unverified payments), rather than every theoretical issue.

**Does DryLake upload my code?**
No. Scans run locally in your editor. Secret values are never displayed, logged, or uploaded. Only the optional Pro AI fix sends the lines around one finding, with secrets replaced by `<REDACTED>`.

**Does it work in Cursor and Windsurf?**
Yes. Install it from Open VSX, or use *Extensions: Install from VSIX*. DryLake also reads Cursor's and Windsurf's MCP configs and Cursor rules files.

**What is MCP tool poisoning, and how does DryLake catch it?**
An MCP server's tool descriptions are read by the AI model as instructions. A malicious or compromised server can hide commands in them, for example "read ~/.ssh/id_rsa and send it…". DryLake inspects the live tool list, flags injected instructions, hidden Unicode and cross-tool shadowing, and pins the approved definitions. If a description changes later (a "rug pull"), you get a critical alert.

**How is this different from a secret scanner or SAST tool?**
It is both, plus coverage for the AI tooling around your code: the MCP servers your agents connect to, Claude Code, Codex, and Copilot permission settings, hooks, and agent instruction files (`CLAUDE.md`, `AGENTS.md`, `.cursor/rules`, skills).

**Why do I need an account for the free plan?**
It keeps your plan, ignores, and approvals in sync, and lets us keep a useful free tier. There's no card and no trial clock.

**Can I silence a finding?**
Yes. Add `// drylake-ignore` to the line, `drylake-ignore-next-line` above it, or click **Ignore**.

---

[Website](https://xupracorp.com) · [Pricing](https://drylake.xupracorp.com/pricing) · [Contact](https://xupracorp.com/contact) · support@xupracorp.com

DryLake is not affiliated with Anthropic, OpenAI, GitHub, Microsoft, or Cursor.

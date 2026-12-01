# DryLake: AI Agent & MCP Security Scanner

[![Version](https://vsmarketplacebadges.dev/version-short/xupracorp.drylake.svg)](https://marketplace.visualstudio.com/items?itemName=xupracorp.drylake)
[![Installs](https://vsmarketplacebadges.dev/installs-short/xupracorp.drylake.svg)](https://marketplace.visualstudio.com/items?itemName=xupracorp.drylake)
[![Rating](https://vsmarketplacebadges.dev/rating-short/xupracorp.drylake.svg)](https://marketplace.visualstudio.com/items?itemName=xupracorp.drylake&ssr=false#review-details)

**Free security scanner for AI coding in VS Code, Cursor, and Windsurf.** DryLake finds security bugs in your code (SAST), leaked API keys and secrets, poisoned MCP servers (tool poisoning, prompt injection, rug pulls), and unsafe AI-agent settings in Claude Code, Codex, and Copilot. It does this **before your coding agent runs.** Fix with your own AI for free, or let DryLake AI write the patch (Pro, **7-day free trial**).

![DryLake demo: code review, MCP security and agent security in VS Code](https://drylake.xupracorp.com/drylake/drylake-tour.gif)

### [▶ Watch the 3-minute narrated demo (real VS Code session)](https://drylake.xupracorp.com/drylake/drylake-demo.mp4)

## 🧠 It improves every time you use it

DryLake learns from every decision you make: each fix, ignore, approval, and agent review.

- **Learns your noise.** Dismiss the same rule twice in a folder, and DryLake hides it there from then on. One click undoes it.
- **Ranks what you actually fix.** Findings you act on move to the top.
- **Learns fixes on its own.** When a finding disappears after you edit and save, DryLake counts it as fixed.
- **Catches regressions.** A bug you fixed that comes back is flagged **CAME BACK**.
- **Teaches the AI.** Your past decisions are given to the agent as examples, so its reviews match how you work.
- **Stays on your machine.** Learning data lives in `~/.drylake/learning.json`, shared by the extension and the DryLake MCP server.

## 🤖 Always-on agent with local LLMs (Ollama, LM Studio, Hermes 3)

Turn on the **DryLake Agent** and it runs continuously while you code. It watches your saves and your MCP and agent configs, and re-scans in the background. Your **local model** reviews each new finding (real or false positive) and drafts a fix that you approve in an inbox.

- **One-click setup:** run **DryLake: Set Up Local AI Agent**. It finds Ollama, LM Studio, or llama.cpp. Recommended model: Nous Research's **Hermes 3** (`ollama pull hermes3`).
- **Code never leaves your network:** the agent only talks to models on this machine or your private network.
- **Nothing changes without you:** every fix is shown as a diff first.

![DryLake agent inbox and learning](https://drylake.xupracorp.com/drylake/screens/agent-learning-card.png)

## 🔌 Works with Hermes Agent, Claude Code, and Cursor (MCP)

**DryLake: Connect DryLake to Hermes Agent / Cursor / Claude Code** adds the DryLake MCP server to your agent. The agent can then call DryLake's tools itself:

| Tool | What your agent can do |
|---|---|
| `drylake_check_code` | Check code **before** writing it to disk |
| `drylake_scan_code` | Run a security review of a folder |
| `drylake_scan_mcp` | Audit every MCP server on the machine |
| `drylake_scan_agents` | Check Claude Code and Codex safety settings and instruction files |

Results use what DryLake has learned from you. All of this requires a free DryLake account.

## Quick start

1. **Install:** `code --install-extension xupracorp.drylake`. Cursor and Windsurf install from Open VSX: search "DryLake".
2. **Create a free account:** click the 🛡 DryLake icon in the activity bar, then **Create free account**.
3. **Click _Scan everything_.** Findings appear in the dashboard, as squiggles in your code, and in the Problems panel. Use **Fix with my AI** (free) or **AI Fix** (Pro).

---

## Three tabs, one scan

### 🔍 Code Review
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

### 🧩 MCP Security
Every MCP server configured for **VS Code, Cursor, Claude Code, Claude Desktop, Windsurf, Codex, Gemini CLI, and Cline**, both user-level and per-project.

- **Inventory:** command or URL, transport, config file, what the server can touch (files, shell, network, cloud, payments).
- **Static checks:** unpinned `npx`/`uvx` packages and Docker images, API keys in plain text in `env`/headers/URL/args, remote servers with no sign-in or over plain HTTP, file servers given `/` or your home folder, `alwaysAllow` / `autoApprove` / `trust: true`, shell + network on one server, duplicate server names.
- **Live tool inspection:** start a server you already use (with your confirmation) and read its real tool list. DryLake checks every tool description for prompt injection, hidden `<IMPORTANT>` blocks, invisible Unicode, credential-file references, and instructions about *other* servers' tools (shadowing).
- **Tool pinning:** approve a server and DryLake fingerprints each tool's name, description, and schema. If a definition changes later (a "rug pull"), you get a **critical** alert.

![MCP Security](https://drylake.xupracorp.com/drylake/screens/mcp-security-card.png)

### 🤖 Agent Security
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
| Code review, MCP & agent scans | ✓ | ✓ | ✓ |
| Live MCP tool inspection + pinning | ✓ | ✓ | ✓ |
| Fix with my AI · Seal secrets | ✓ | ✓ | ✓ |
| Fix with DryLake AI + diff preview | | ✓ | ✓ |
| Organization audit log + CSV/JSON export | | | ✓ |
| Agent ID: owner and approval per MCP server | | | ✓ |

A free DryLake account is required to scan. [Pricing →](https://drylake.xupracorp.com/pricing)

---

## Privacy

- Scans run **locally** in your editor.
- **Secret values are never displayed, logged, or uploaded.** Evidence is redacted (`sk_l••••`).
- DryLake AI fixes (Pro) send **only the lines around one finding**, with secrets replaced by `<REDACTED>`.
- Live MCP inspection only starts a server **after you confirm** and stops it as soon as the tool list arrives.
- The Enterprise audit log records **who did what to which rule**, never code.
- The optional audit timer (off by default) sends a redacted brief, with names, paths and severities only, to the Claude or Codex CLI already on your machine.

## Commands

`DryLake: Scan Everything` · `Review My Changes` · `Review Current File` · `Scan MCP Servers` · `Inspect MCP Server Tools` · `Scan Agent Security` · `Seal Secret` · `Export Report` · `Open Security Dashboard`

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

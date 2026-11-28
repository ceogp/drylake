# DryLake: Agentic Security

Security review for the coding agents already in your editor.

DryLake Guard checks MCP servers, agent rules, IDE extensions, secrets, prompt injection, supply-chain risk, and workspace blast radius before Claude, Cursor, Codex, or Copilot run.

Installing the extension does not include a hosted model. Hosted planning and Fix with AI are a $10 per month membership. Bring your own Claude, OpenAI, Databricks, or Hermes key when you want those calls on your account.

DryLake is backed by [99VC](https://ninetynine.vc/) and [AWS Startups](https://aws.amazon.com/startups/).

![DryLake Guard security workflow](https://drylake.xupracorp.com/marketplace/extension/media/guard-security.gif)

## What DryLake Guard checks

- **MCP risk:** Finds MCP configs for VS Code, Cursor, Claude, and workspace setups, then flags unpinned packages, broad tool gateways, secret-like env vars, and deploy-capable tools.
- **Agent skills and rules:** Scans `AGENTS.md`, `CLAUDE.md`, Cursor rules, Claude/Codex/Cline/Roo-style rules, and `SKILL.md` files for drift, bloat, and unsafe agent context.
- **IDE extension access:** Reviews installed extension manifests, activation events, contributed commands, debug/task access, publisher signals, and AI/agent overlap.
- **Secret hygiene:** Detects secret-like variable names, token patterns, credential-like files, and protected paths without storing secret values.
- **Workspace blast radius:** Maps deploy scripts, CI/CD, Docker, Terraform, Kubernetes, cloud configs, package scripts, and command-capable agent surfaces.
- **Context bloat:** Finds long or duplicate agent instructions and generated folders that agents may pull into context.

## Membership

The scan runs in the editor. Hosted planning, Fix with AI, and cloud analysis require a DryLake membership.

- Fix with AI
- Active Guard / Watchdog
- Deep Cloud Analysis
- Team Baseline
- Continuous Watch
- Suspicious artifact scan

Cloud review uses AWS-backed storage for artifacts you choose to upload. AWS service terms for GuardDuty Malware Protection apply: [AWS Service Terms - Amazon GuardDuty](https://aws.amazon.com/service-terms/#87._Amazon_GuardDuty).

![DryLake Guard membership workflow](https://drylake.xupracorp.com/marketplace/extension/media/guard-paid-features.gif)

- **Fix with AI:** Turn selected redacted findings into a review-ready remediation plan.
- **Deep Cloud Analysis:** Approve upload of redacted findings, MCP metadata, extension metadata, package scripts, and file path inventory for a richer cloud-side review.
- **Saved reports:** Keep report history on the DryLake site and reopen a report from the extension.
- **Team Baseline and policy:** Mark a clean report as a baseline, diff later scans against it, and enforce MCP or extension denylists.
- **Continuous Watch and local Watchdog:** Continuous Watch records scheduled team drift. Local Watchdog stays on the machine and watches for risky local changes.

## Plan the fix in the same extension

After the review, DryLake can turn the task into phase cards and hand each phase to the coding agent you already use.

![DryLake review handoff](https://drylake.xupracorp.com/marketplace/extension/media/agent-control.gif)

- Membership planning uses Claude Sonnet 5.5.
- Assign a phase to Claude Code, Codex, Cursor, Copilot, or another agent already in the workspace.
- Attach a skill for review, testing, or implementation.
- Use your own OpenAI, Claude, Databricks, or Hermes key when you want that provider.

## Source

The extension source is public:

[github.com/ceogp/drylake](https://github.com/ceogp/drylake)

Hosted model calls are paid.

## Support

- Product: <https://drylake.xupracorp.com/>
- Source: <https://github.com/ceogp/drylake>
- Discord: <https://discord.gg/WQdapuVn>
- Support: support@xupracorp.com

## Non-affiliation

DryLake is not affiliated with Anthropic, OpenAI, Google, GitHub, Microsoft, Cursor, or the makers of the other coding agents it can review.

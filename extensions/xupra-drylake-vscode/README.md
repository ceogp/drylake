# DryLake: Secrets and MCP Security

Scan MCP servers and secret-like values before a coding agent runs.

DryLake reads MCP configs for VS Code, Cursor, and Claude, then flags unpinned servers, broad tool access, prompt-injection patterns, and secret-like names. The scan stays on this machine. It records the name and the file location. It does not store the secret value.

Installing the extension does not include a hosted model. Fix with AI is a $10 per month membership. Bring your own Claude, OpenAI, Databricks, or Hermes key when you want that call on your account.

DryLake is backed by [99VC](https://ninetynine.vc/) and [AWS Startups](https://aws.amazon.com/startups/).

![DryLake secrets and MCP scan](https://drylake.xupracorp.com/marketplace/extension/media/guard-security.gif)

## What the scan checks

- **MCP servers:** Finds MCP configs, then flags unpinned packages, broad tool gateways, secret-like env names, and deploy-capable tools.
- **Secrets:** Detects secret-like variable names, token patterns, and credential-like paths. Values stay off the report.
- **Prompt injection:** Flags instruction files and MCP tool text that try to override the agent or send data out.
- **Extension access:** Reviews installed extension manifests for shell, credential, and agent overlap.
- **Deploy surface:** Lists deploy scripts, CI workflows, and infrastructure files that sit next to those secrets.

## Seal

Seal replaces one named assignment with `${drylake:NAME}`. The value is sealed with AES-256-GCM outside the workspace. RSA is not used. The same-user secret store can still be read by a program running as you.

![DryLake seals a named secret](https://drylake.xupracorp.com/marketplace/extension/media/guard-paid-features.gif)

## Scheduled audit

`drylake.audit.interval` is off, 5m, 10m, 30m, or 1h. The default is 1h. On that interval DryLake reruns the local scan and asks the `claude` or `codex` command on your PATH to review the redacted brief. The timer does not send secret values or workspace file contents, and it does not edit files.

## Membership

The local scan is included with the extension. Fix with AI and cloud analysis require a DryLake membership.

- Fix with AI turns a redacted finding into a remediation plan. You review it before anything changes.
- Deep Cloud Analysis uploads only the artifacts you approve.
- Team Baseline diffs a later scan against a clean report.
- Local Watchdog stays on the machine and watches for risky local changes.

Cloud review uses AWS-backed storage for artifacts you choose to upload. AWS service terms for GuardDuty Malware Protection apply: [AWS Service Terms - Amazon GuardDuty](https://aws.amazon.com/service-terms/#87._Amazon_GuardDuty).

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

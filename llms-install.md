# Installing the DryLake Security MCP server

DryLake Security is a hosted (remote) MCP server. There is nothing to build or run locally.

- Endpoint: `https://drylake.xupracorp.com/api/mcp`
- Transport: Streamable HTTP
- Auth: `Authorization: Bearer <DRYLAKE_API_KEY>`

## Steps

1. Ask the user for a DryLake API key. If they don't have one, tell them to create a free account and key at
   https://drylake.xupracorp.com/app/api-keys (the key is shown once; it is valid for 30 days).
2. Add the server to the MCP settings file:

```json
{
  "mcpServers": {
    "drylake": {
      "type": "streamableHttp",
      "url": "https://drylake.xupracorp.com/api/mcp",
      "headers": { "Authorization": "Bearer DRYLAKE_API_KEY" }
    }
  }
}
```

3. Replace `DRYLAKE_API_KEY` with the user's key, then call the `drylake_account` tool to confirm the connection.

## Tools

| Tool | Plan | Purpose |
|---|---|---|
| `drylake_check_command` | Free | Agentic firewall: check a shell command, file write or URL before acting (allow / ask / deny with the reason) |
| `drylake_vibe_check` | Free | Security Vibe Check for AI-built apps: Supabase RLS, service-role keys in the browser, public env secrets, Firebase rules, Stripe webhooks |
| `drylake_check_code` | Free | Check code for injection, hardcoded secrets, weak crypto, XSS, SSRF, path traversal, CI/CD and IaC risks |
| `drylake_check_agent_config` | Free | Audit mcp.json / Claude Desktop / Codex configs, Claude Code settings, and CLAUDE.md / AGENTS.md / rules / skills |
| `drylake_fix_code` | Pro | Return a fixed version of the code with an explanation (secrets are redacted first) |
| `drylake_account` | Free | Show the account, plan and available tools |
| `drylake_audit_log` | Enterprise | Organization security events |

Docs: https://drylake.xupracorp.com/mcp

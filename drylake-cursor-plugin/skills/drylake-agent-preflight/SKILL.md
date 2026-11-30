---
name: drylake-agent-preflight
description: Use DryLake to scan MCP configs and secrets, seal values out of the project, and recheck on a timer.
---

# DryLake secrets and MCP

Use this skill before a coding agent reads a workspace that may contain MCP configs or secrets.

## When To Use

- A repo has `.env`, MCP config, or API key names
- An agent is about to run with tool access
- A scheduled recheck should look for new leaks

## Workflow

1. Scan MCP configs, skills, and secret-like names. Record the name and the path. Do not copy secret values into the chat.
2. Seal a confirmed secret. The file should show `${drylake:NAME}`. The value stays outside the workspace, sealed with AES-256-GCM.
3. On the interval the user set (5 minutes, 10 minutes, 30 minutes, or 1 hour), run the scan again and review only the redacted brief.
4. Do not print secret values, tokens, or private keys.

## Output Discipline

When reporting back to the user, include:

- secret names and file paths found
- which names are sealed
- whether the redacted brief changed
- remaining risk if a value is still in a file the agent can read


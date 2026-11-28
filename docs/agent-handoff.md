# Agent handoff

This file is the map for the next agent. It lists the live URLs, the AWS resources, and where the credentials are. Secret values are not in git.

## Product position

DryLake is paid agentic security. Hosted planning and Fix with AI require a membership. The live Stripe price is the Pro price at $10 per month. The hosted model is Claude Sonnet 5.5. Bring-your-own Claude, OpenAI, Databricks, and Hermes keys stay available because those calls use the customer's key.

Do not turn free hosted model access back on. Unpaid organizations get HTTP 402 from the planning routes.

## Code

- GitLab, private: https://gitlab.com/gmkdigitalmedia1/drylake
- Branch with the restored app and this change: `feature/agent-preflight-platform`
- GitHub remotes that also exist: https://github.com/gmkdigitalmedia/drylake and https://github.com/ceogp/drylake
- Local workspace: `C:\Users\ibm\Documents\drylake`

## Live URLs

- App: https://drylake.xupracorp.com
- Health: https://drylake.xupracorp.com/api/v1/health
- Pricing: https://drylake.xupracorp.com/pricing
- Sign-up: https://drylake.xupracorp.com/sign-up
- Billing: https://drylake.xupracorp.com/billing
- Guard: https://drylake.xupracorp.com/guard
- Install: https://drylake.xupracorp.com/extensions/install
- Marketplace listing: https://marketplace.visualstudio.com/items?itemName=xupracorp.drylake
- Cognito hosted login: https://drylake-auth-355825201962.auth.ap-northeast-1.amazoncognito.com
- Extension connect start: `POST https://drylake.xupracorp.com/api/v1/extension/connect/start`

The VS Code listing is still 0.7.8, last updated 2026-06-15, titled “Drylake- Agent Control - Free LLM - Free Security Scans - Opensource LLM”. The repo extension is 0.7.9, display name “DryLake: Agentic Security”. Publishing that version is what changes the public Marketplace page and the “last updated” date. This machine has no `VSCE_PAT`. Put a Marketplace Manage personal access token for publisher `xupracorp` in `.env` as `VSCE_PAT` and publish with `npx @vscode/vsce publish` from `extensions/xupra-drylake-vscode`. Do not print the token. The Open VSX token cannot publish to Visual Studio Marketplace.

## Do not touch

`xupracorp.com` and `www.xupracorp.com` are the robot-lab site on EC2 `i-05151d07e99deeaeb` (`52.197.31.157`). Its nginx redirects every host to the apex. Do not point apex DNS at the DryLake server.

Also leave these alone: EC2 `jdt-livecheck` (`i-01ec25078cf2280a8`), EC2 `japandirect-trucks` (`i-00c43c5b211cecbad`), and RDS `japandirect-postgres`.

## AWS

- Account: `355825201962`
- Region: `ap-northeast-1`
- CLI identity comes from `C:\Users\ibm\.aws\credentials`. The `AWS_ACCESS_KEY_ID` values in `.env` are empty. Do not let an empty `.env` override the shared credentials file.
- DryLake instance: `i-089e0640f2e06573f`, Elastic IP `35.75.84.231`
- Security group: `sg-085eeb6a284222af5`
- SSH user: `ubuntu`
- SSH private key on this machine: `C:\Users\ibm\.ssh\id_ed25519`
- App directory: `/srv/xupra-drylake`
- Process: systemd `xupra-drylake`, nginx proxies port 443 to `127.0.0.1:3000`
- Database: PostgreSQL on the same host, database `xupra_drylake`, user `xupra_app`
- DNS: Cloudflare. The token can edit DNS records. It cannot read zone SSL settings.
- Cognito pool: `ap-northeast-1_6Jhe67hkl`
- Cognito app client: `4q6j50kdvi1hf151fisvda25tv`
- Old Cognito pool `ap-northeast-1_B9vcje67d` is deleted. Old logins cannot be restored.
- Google sign-in is not restored. Login is the Cognito hosted UI. A Google client may be inside the credential bundle, and that client is not attached to this pool.

## Credentials for the next agent

One bundle holds the env file, the Cognito client secret, the database password, the app encryption key, the operator basic-auth password, the Cloudflare token, the GitLab token, Stripe keys, the Anthropic key, and the DryLake SSH private key.

On this machine, gitignored:

`storage/agent-handoff/access.json`

From any machine that can use this AWS account:

```powershell
aws secretsmanager get-secret-value --region ap-northeast-1 --secret-id xupra-drylake/agent-handoff --query SecretString --output text
```

Copy that JSON into a local env or into `storage/agent-handoff/access.json`. Do not commit it.

## Deploy again

Keep the existing database. `prisma migrate deploy` is safe. Do not run a reset.

The deploy env is `storage/staging/deploy/staging.env`. The bootstrap script is `scripts/deploy/remote-bootstrap.sh`. A new archive must include the working tree. `git archive HEAD` misses uncommitted files.

Origin TLS is the self-signed certificate at `/etc/ssl/certs/drylake.crt`. Cloudflare terminates browser TLS. The bootstrap script keeps that certificate when Let's Encrypt is absent.

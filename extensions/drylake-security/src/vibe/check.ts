import { type Finding, type Severity, gradeForScore, scoreFindings } from "../core/findings";
import { analyzeText } from "../review/analyze";
import { findSecret, jwtRole } from "../firewall/policy";

/**
 * App Security Check: the ship-blockers that sink AI-built ("AI-built") apps.
 * Pure: takes file paths + text, returns findings. Paths are workspace-relative with forward slashes.
 */

export type VibeFile = { path: string; text: string };
export type VibeResult = { score: number; grade: string; verdict: string; findings: Finding[]; checked: string[]; stack: string[] };

const PUBLIC_PREFIX = /\b(NEXT_PUBLIC|VITE|REACT_APP|EXPO_PUBLIC|NUXT_PUBLIC|GATSBY|PUBLIC|SVELTEKIT_PUBLIC)_([A-Z0-9_]+)/g;
const SECRET_NAME = /SERVICE_ROLE|SECRET|PRIVATE|PASSWORD|PASSWD|OPENAI|ANTHROPIC|CLAUDE|GROQ|MISTRAL|REPLICATE|ELEVENLABS|RESEND|SENDGRID|TWILIO_AUTH|DATABASE_URL|DB_URL|POSTGRES|MONGO|STRIPE_SK|STRIPE_SECRET|WEBHOOK_SECRET|ADMIN_KEY|JWT/;
const ENV_NAME = /(?:^|\/)\.env(?:\.[A-Za-z0-9_-]+)?$/;
const ENV_TEMPLATE = /\.env\.(?:example|sample|template|dist|defaults)$/i;
const SERVER_PATH = /(?:^|\/)(?:api|server|servers|backend|functions|supabase\/functions|netlify\/functions|lambda|scripts|cron|workers?|edge-functions|routes\/api|pages\/api|app\/api|actions)(?:\/|$)|\.server\.[jt]sx?$|(?:^|\/)(?:middleware|route|server)\.[jt]s$|\.(?:py|go|rb|php|java|cs|rs)$/i;
const CODE = /\.(?:[cm]?[jt]sx?|vue|svelte|astro|py|go|rb|php|java|cs|rs|dart|kt|swift)$/i;

let seq = 0;
function finding(f: Omit<Finding, "id" | "tab" | "category" | "fixable"> & { fixable?: boolean }): Finding {
  return { ...f, id: `vibe:${f.ruleId}:${f.file ?? ""}:${f.line ?? 0}:${seq++}`, tab: "code", category: "App Security Check", fixable: f.fixable ?? Boolean(f.file) };
}

function lineAt(text: string, index: number) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) if (text[i] === "\n") line++;
  return line;
}

export function isClientFile(path: string, text: string): boolean {
  if (/^\s*["']use client["']/m.test(text.slice(0, 300))) return true;
  if (/^\s*["']use server["']/m.test(text.slice(0, 300))) return false;
  if (SERVER_PATH.test(path)) return false;
  return /\.(?:[jt]sx|vue|svelte|astro)$/.test(path) || /(?:^|\/)(?:src|app|pages|components|lib|hooks|utils|public|client|frontend|web)\//.test(path) && /\.[cm]?[jt]sx?$/.test(path);
}

// ── gitignore ───────────────────────────────────────
function globToRegex(glob: string) {
  return new RegExp(`^${glob.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*\*\/?/g, "\u0000").replace(/\*/g, "[^/]*").replace(/\?/g, "[^/]").replace(/\u0000/g, ".*")}$`);
}

export function gitIgnored(path: string, gitignore: string | undefined): boolean {
  if (!gitignore) return false;
  const base = path.split("/").pop() ?? path;
  let ignored = false;
  for (const raw of gitignore.split(/\r?\n/)) {
    let line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const negate = line.startsWith("!");
    if (negate) line = line.slice(1);
    const anchored = line.startsWith("/");
    line = line.replace(/^\//, "").replace(/\/$/, "");
    const re = globToRegex(line);
    const hit = line.includes("/") || anchored ? re.test(path) : re.test(base) || path.split("/").some((seg) => re.test(seg));
    if (hit) ignored = !negate;
  }
  return ignored;
}

// ── checks ──────────────────────────────────────────

function envChecks(file: VibeFile, gitignore: string | undefined, out: Finding[]) {
  if (!ENV_NAME.test(file.path) || ENV_TEMPLATE.test(file.path)) return;
  const hasValues = /^\s*[A-Z][A-Z0-9_]*\s*=\s*\S{8,}/m.test(file.text);
  if (hasValues && !gitIgnored(file.path, gitignore)) {
    out.push(finding({
      ruleId: "vibe.env-not-ignored", severity: "high", title: `${file.path} is not in .gitignore`, file: file.path, line: 1,
      message: "This file holds real values and Git will commit it. Once pushed, every key in it is public (and bots scrape GitHub for keys within minutes).",
      fix: "Add `.env*` (and `!.env.example`) to .gitignore. If it was ever pushed, rotate every key in it.",
    }));
  }
  for (const m of file.text.matchAll(/^\s*((?:NEXT_PUBLIC|VITE|REACT_APP|EXPO_PUBLIC|NUXT_PUBLIC|GATSBY|PUBLIC)_[A-Z0-9_]+)\s*=\s*(.*)$/gm)) {
    const [, name, value] = m;
    const v = value.trim().replace(/^["']|["']$/g, "");
    const role = /^eyJ/.test(v) ? jwtRole(v) : undefined;
    const secret = role === "service_role" ? { label: "Supabase service-role key" } : findSecret(v);
    if (secret || SECRET_NAME.test(name.replace(/^[A-Z]+_PUBLIC_|^(?:VITE|REACT_APP|GATSBY|PUBLIC)_/, ""))) {
      out.push(finding({
        ruleId: "vibe.public-env-secret", severity: secret ? "critical" : "high", title: `Secret exposed to the browser: ${name}`,
        file: file.path, line: lineAt(file.text, m.index ?? 0),
        message: `Variables starting with ${name.split("_")[0]}_ are bundled into your website's JavaScript, so anyone can read ${secret ? `this ${secret.label}` : "this value"} with View Source.`,
        fix: "Rename it without the public prefix, use it only in server code (API route, server action, edge function), and rotate the key.",
        evidence: `${name}=…`,
      }));
    }
  }
}

function serviceRoleChecks(file: VibeFile, out: Finding[]) {
  if (ENV_NAME.test(file.path) || !CODE.test(file.path) && !/\.(?:json|html|ya?ml)$/.test(file.path)) return;
  for (const m of file.text.matchAll(/\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g)) {
    if (jwtRole(m[0]) !== "service_role") continue;
    const client = isClientFile(file.path, file.text) || /\.html$/.test(file.path);
    out.push(finding({
      ruleId: "vibe.supabase-service-role", severity: client ? "critical" : "high",
      title: client ? "Supabase service-role key in frontend code" : "Supabase service-role key hardcoded",
      file: file.path, line: lineAt(file.text, m.index ?? 0),
      message: client
        ? "The service-role key skips every Row Level Security rule. In frontend code, anyone can read, change or delete your whole database."
        : "The service-role key skips Row Level Security. Hardcoded, it ends up in Git history.",
      fix: "Use the anon (publishable) key in the browser. Keep the service-role key in a server-only env var, and rotate it in Supabase now.",
      evidence: "eyJ… (role: service_role)",
    }));
  }
  if (isClientFile(file.path, file.text) && /\bauth\.admin\.\w+\(/.test(file.text)) {
    const i = file.text.search(/\bauth\.admin\.\w+\(/);
    out.push(finding({
      ruleId: "vibe.supabase-admin-client", severity: "critical", title: "Supabase admin API called from the browser", file: file.path, line: lineAt(file.text, i),
      message: "auth.admin only works with the service-role key, so this code ships that key to every visitor.",
      fix: "Move admin calls to a server route or edge function and check the caller is an admin there.",
    }));
  }
}

function aiKeyInBrowser(file: VibeFile, out: Finding[]) {
  if (!CODE.test(file.path)) return;
  const i = file.text.search(/dangerouslyAllowBrowser\s*:\s*true/);
  if (i >= 0) {
    out.push(finding({
      ruleId: "vibe.ai-key-browser", severity: "high", title: "AI API key used in the browser", file: file.path, line: lineAt(file.text, i),
      message: "dangerouslyAllowBrowser ships your OpenAI/Anthropic key to every visitor. Someone will find it and run up your bill.",
      fix: "Call the model from a server route and have the browser call that route (with auth and a rate limit).",
    }));
  }
  if (isClientFile(file.path, file.text)) {
    const m = /process\.env\.(?!NEXT_PUBLIC_|VITE_|REACT_APP_|EXPO_PUBLIC_)([A-Z0-9_]*(?:OPENAI|ANTHROPIC|SECRET|SERVICE_ROLE|STRIPE_SECRET|PRIVATE)[A-Z0-9_]*)|import\.meta\.env\.(VITE_[A-Z0-9_]*(?:OPENAI|ANTHROPIC|SECRET|SERVICE_ROLE|PRIVATE)[A-Z0-9_]*)/.exec(file.text);
    if (m) {
      out.push(finding({
        ruleId: "vibe.secret-in-client", severity: "high", title: `Server secret read in client code: ${m[1] ?? m[2]}`, file: file.path, line: lineAt(file.text, m.index),
        message: "This file runs in the browser. Either the secret is bundled for everyone to see, or it is undefined and the feature silently breaks.",
        fix: "Move this call into an API route or server action and keep the key server-side.",
      }));
    }
  }
}

type Table = { name: string; file: string; line: number };

function sqlChecks(files: VibeFile[], out: Finding[]) {
  const sql = files.filter((f) => /\.sql$/i.test(f.path));
  if (!sql.length) return;
  const all = sql.map((f) => f.text).join("\n");
  const tables: Table[] = [];
  for (const f of sql) {
    for (const m of f.text.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?(?:"?public"?\.)?"?([a-z_][\w]*)"?\s*\(/gi)) {
      if (/^(?:auth|storage|extensions|_)/i.test(m[1])) continue;
      tables.push({ name: m[1], file: f.path, line: lineAt(f.text, m.index ?? 0) });
    }
  }
  for (const t of tables) {
    const rls = new RegExp(`alter\\s+table\\s+(?:only\\s+)?(?:"?public"?\\.)?"?${t.name}"?\\s+enable\\s+row\\s+level\\s+security`, "i");
    if (!rls.test(all)) {
      out.push(finding({
        ruleId: "vibe.rls-missing", severity: "critical", title: `Table "${t.name}" has no Row Level Security`, file: t.file, line: t.line,
        message: "Without RLS, anyone with your public anon key (it is in your website) can read and change every row in this table. This is how most AI-built app breaches happen.",
        fix: `Add \`alter table public.${t.name} enable row level security;\` and policies that check \`auth.uid()\`, e.g. \`using (auth.uid() = user_id)\`.`,
      }));
    }
  }
  for (const f of sql) {
    for (const m of f.text.matchAll(/create\s+policy\s+"?([^"\n]+?)"?\s+on\s+(?:"?public"?\.)?"?(\w+)"?([\s\S]*?);/gi)) {
      const body = m[3];
      const cmd = /\bfor\s+(all|insert|update|delete|select)\b/i.exec(body)?.[1]?.toLowerCase() ?? "all";
      const open = /\busing\s*\(\s*true\s*\)|\bwith\s+check\s*\(\s*true\s*\)/i.test(body);
      const anon = /\bto\s+(?:anon|public)\b/i.test(body) || !/\bto\s+authenticated\b/i.test(body);
      if (!open) continue;
      const write = cmd !== "select";
      out.push(finding({
        ruleId: write ? "vibe.rls-open-write" : "vibe.rls-open-read", severity: write ? (anon ? "critical" : "high") : "low",
        title: write ? `Policy lets ${anon ? "anyone" : "any logged-in user"} ${cmd === "all" ? "change" : cmd} every row in "${m[2]}"` : `Everyone can read every row in "${m[2]}"`,
        file: f.path, line: lineAt(f.text, m.index ?? 0),
        message: write ? "using (true) / with check (true) turns RLS off for this action, so one user can edit or delete other users' data." : "Fine for public content (posts, products). Not fine for profiles, orders or messages.",
        fix: write ? "Limit it to the row owner: `using (auth.uid() = user_id) with check (auth.uid() = user_id)`." : "If the table has private data, change it to `using (auth.uid() = user_id)`.",
      }));
    }
  }
}

function firebaseChecks(file: VibeFile, out: Finding[]) {
  if (/(?:^|\/)(?:firestore|storage)\.rules$/.test(file.path)) {
    const open = /allow\s+(?:read\s*,\s*write|write\s*,\s*read|write|read|create|update|delete)[^;]*:\s*if\s+true\s*;|allow\s+(?:read\s*,\s*)?write\s*;/i.exec(file.text);
    if (open) {
      out.push(finding({
        ruleId: "vibe.firebase-open", severity: /write|create|update|delete/i.test(open[0]) ? "critical" : "high", title: `${file.path} lets anyone ${/write/i.test(open[0]) ? "write" : "read"}`,
        file: file.path, line: lineAt(file.text, open.index),
        message: "`if true` means no login is needed. Anyone can dump or wipe this data with your public Firebase config.",
        fix: "Require auth and ownership: `allow read, write: if request.auth != null && request.auth.uid == userId;`",
      }));
    }
    const test = /request\.time\s*<\s*timestamp\.date\(/.exec(file.text);
    if (test) {
      out.push(finding({
        ruleId: "vibe.firebase-test-mode", severity: "high", title: "Firebase rules still in test mode", file: file.path, line: lineAt(file.text, test.index),
        message: "Test-mode rules let anyone read and write until the date passes, then lock everyone (including your users) out.",
        fix: "Replace with real rules that check request.auth before you launch.",
      }));
    }
  }
  if (/(?:^|\/)database\.rules\.json$/.test(file.path)) {
    const m = /"\.(read|write)"\s*:\s*(?:true|"true")/.exec(file.text);
    if (m) {
      out.push(finding({
        ruleId: "vibe.firebase-open", severity: m[1] === "write" ? "critical" : "high", title: `Realtime Database open to ${m[1]}`, file: file.path, line: lineAt(file.text, m.index),
        message: `".${m[1]}": true lets anyone on the internet ${m[1]} your data.`,
        fix: 'Use `"auth != null && auth.uid === $uid"` style rules.',
      }));
    }
  }
}

function webhookChecks(file: VibeFile, out: Finding[]) {
  if (!CODE.test(file.path)) return;
  if (!/stripe/i.test(file.text) || !/webhook/i.test(file.path + file.text.slice(0, 2000))) return;
  if (!/checkout\.session\.completed|invoice\.paid|customer\.subscription|event\.type|payment_intent\.succeeded/.test(file.text)) return;
  if (/constructEvent(?:Async)?\(|verifyHeader|webhooks\.construct_event|Webhook\.construct_event|ConstructEvent\(/.test(file.text)) return;
  const i = file.text.search(/checkout\.session\.completed|event\.type/);
  out.push(finding({
    ruleId: "vibe.stripe-webhook-unverified", severity: "critical", title: "Stripe webhook does not verify the signature", file: file.path, line: lineAt(file.text, i),
    message: "Anyone can POST a fake \"payment succeeded\" event to this URL and get paid features for free.",
    fix: "Verify with `stripe.webhooks.constructEvent(rawBody, req.headers['stripe-signature'], process.env.STRIPE_WEBHOOK_SECRET)` before trusting the event.",
  }));
}

function apiAuthChecks(file: VibeFile, out: Finding[]) {
  if (!/(?:^|\/)(?:app\/api\/.+\/route|pages\/api\/.+|api\/.+)\.[jt]s$/.test(file.path) && !/^\s*["']use server["']/m.test(file.text.slice(0, 300))) return;
  const write = /\.(?:insert|upsert|update|delete)\(|prisma\.\w+\.(?:create|update|upsert|delete|deleteMany|updateMany)\(|\b(?:INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM)\b|\.(?:save|destroy|remove)\(\s*\)|db\.(?:insert|update|delete)\(/i.exec(file.text);
  if (!write) return;
  if (/\b(?:auth|getServerSession|getSession|getUser|currentUser|getAuth|requireUser|requireAuth|withAuth|verifyToken|verifyIdToken|jwt\.verify|clerk|lucia|session|authorization|apiKey|x-api-key|isAdmin|CRON_SECRET|constructEvent)\b/i.test(file.text)) return;
  out.push(finding({
    ruleId: "vibe.api-no-auth", severity: "high", title: "API route changes data without checking who is calling", file: file.path, line: lineAt(file.text, write.index),
    message: "No login or permission check found in this endpoint. Anyone who finds the URL can create, change or delete data.",
    fix: "Get the user from the session first and return 401 if missing; then check they own the record they are changing.",
  }));
}

function corsChecks(file: VibeFile, out: Finding[]) {
  if (!CODE.test(file.path)) return;
  const star = /Access-Control-Allow-Origin["']?\s*[,:]\s*["']\*["']|origin\s*:\s*["']\*["']|origin\s*:\s*true/.exec(file.text);
  if (star && /credentials\s*:\s*true|Allow-Credentials["']?\s*[,:]\s*["']?true/i.test(file.text)) {
    out.push(finding({
      ruleId: "vibe.cors-credentials", severity: "high", title: "CORS allows any website with cookies", file: file.path, line: lineAt(file.text, star.index),
      message: "Any site a logged-in user visits can call your API as that user.",
      fix: "List your real domains in `origin` instead of * / true.",
    }));
  }
  const tls = /NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*["']?0|rejectUnauthorized\s*:\s*false/.exec(file.text);
  if (tls) {
    out.push(finding({
      ruleId: "vibe.tls-off", severity: "medium", title: "HTTPS certificate checks turned off", file: file.path, line: lineAt(file.text, tls.index),
      message: "Usually added to make an error go away. It lets anyone on the network read and change traffic, including API keys.",
      fix: "Remove it and fix the certificate problem (often a missing CA or wrong hostname).",
    }));
  }
}

const WEIGHT: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };

export function detectStack(files: VibeFile[]): string[] {
  const all = files.map((f) => f.path).join("\n");
  const pkg = files.find((f) => f.path === "package.json")?.text ?? "";
  const s: string[] = [];
  if (/@supabase\/|supabase\//.test(pkg + all)) s.push("Supabase");
  if (/"firebase"|firebase\.json|firestore\.rules/.test(pkg + all)) s.push("Firebase");
  if (/"next"/.test(pkg)) s.push("Next.js");
  if (/"vite"/.test(pkg)) s.push("Vite");
  if (/"expo"/.test(pkg)) s.push("Expo");
  if (/"stripe"|"@stripe\//.test(pkg)) s.push("Stripe");
  if (/"openai"|"@anthropic-ai\/sdk"|"ai"\s*:/.test(pkg)) s.push("AI SDK");
  if (/"@prisma\/client"|"drizzle-orm"/.test(pkg)) s.push("ORM");
  return s;
}

export function vibeCheck(files: VibeFile[]): VibeResult {
  seq = 0;
  const gitignore = files.find((f) => f.path === ".gitignore")?.text;
  const out: Finding[] = [];
  for (const f of files) {
    envChecks(f, gitignore, out);
    serviceRoleChecks(f, out);
    aiKeyInBrowser(f, out);
    firebaseChecks(f, out);
    webhookChecks(f, out);
    apiAuthChecks(f, out);
    corsChecks(f, out);
    // Hardcoded live keys anywhere in code (reuse the code-review engine, criticals only).
    if (CODE.test(f.path) && f.text.length < 400_000) {
      for (const r of analyzeText(f.path, f.text)) {
        if (r.severity === "critical" && /secret|key|token|credential/i.test(`${r.category} ${r.ruleId}`)) out.push({ ...r, id: `vibe:${r.id}`, category: "App Security Check" });
      }
    }
  }
  sqlChecks(files, out);
  const stack = detectStack(files);
  if (stack.includes("Supabase") && !files.some((f) => /\.sql$/i.test(f.path))) {
    out.push(finding({
      ruleId: "vibe.rls-unverified", severity: "low", title: "Could not verify Supabase Row Level Security", fixable: false,
      message: "This project uses Supabase but has no SQL migrations, so DryLake can't see your RLS policies.",
      fix: "In the Supabase dashboard open Advisors > Security and fix any \"RLS disabled\" warnings, or run `supabase db pull` so the policies live in your repo.",
    }));
  }
  const findings = out.sort((a, b) => WEIGHT[a.severity] - WEIGHT[b.severity]);
  const score = scoreFindings(findings);
  return {
    score,
    grade: gradeForScore(score),
    verdict: score >= 90 ? "Ship it" : score >= 75 ? "Almost ready" : score >= 50 ? "Risky: fix before launch" : "Do not ship yet",
    findings,
    checked: ["Keys in public env vars", "Supabase service-role key", "Row Level Security", "Firebase rules", ".env in Git", "AI keys in the browser", "Stripe webhooks", "API routes without auth", "CORS and TLS", "Hardcoded live keys"],
    stack,
  };
}

export function badgeMarkdown(score: number) {
  const color = score >= 90 ? "brightgreen" : score >= 75 ? "green" : score >= 50 ? "orange" : "red";
  return `[![DryLake App Security Check](https://img.shields.io/badge/DryLake_App_Security-${score}%2F100-${color})](https://drylake.xupracorp.com/scan)`;
}

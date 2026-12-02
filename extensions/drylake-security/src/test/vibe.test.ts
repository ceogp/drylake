import { describe, it } from "node:test";
import { expect } from "./expect";

import { gitIgnored, vibeCheck } from "../vibe/check";

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = (role: string) => `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${b64({ iss: "supabase", ref: "abcdefghijkl", role, iat: 1700000000 })}.c2lnbmF0dXJlc2lnbmF0dXJlc2ln`;
const rules = (files: Array<{ path: string; text: string }>) => vibeCheck(files).findings.map((f) => f.ruleId);

describe("security vibe check", () => {
  it("catches a service-role key in the browser but not the anon key", () => {
    const ids = rules([{ path: "src/lib/supabase.ts", text: `import { createClient } from "@supabase/supabase-js";\nexport const sb = createClient(url, "${jwt("service_role")}");` }]);
    expect(ids).toContain("vibe.supabase-service-role");
    expect(vibeCheck([{ path: "src/lib/supabase.ts", text: `createClient(url, "${jwt("anon")}")` }]).findings).toHaveLength(0);
  });

  it("catches secrets in public env vars and unignored .env", () => {
    const r = vibeCheck([
      { path: ".env.local", text: "NEXT_PUBLIC_SUPABASE_URL=https://x.supabase.co\nNEXT_PUBLIC_OPENAI_API_KEY=sk-proj-abcdefghijklmnopqrstuvwxyz012345\n" },
      { path: ".gitignore", text: "node_modules\n" },
    ]);
    const ids = r.findings.map((f) => f.ruleId);
    expect(ids).toContain("vibe.public-env-secret");
    expect(ids).toContain("vibe.env-not-ignored");
    expect(r.findings.filter((f) => f.ruleId === "vibe.public-env-secret")).toHaveLength(1);
    expect(r.score).toBeLessThan(50);
  });

  it("knows .gitignore patterns", () => {
    expect(gitIgnored(".env.local", ".env*\n!.env.example")).toBe(true);
    expect(gitIgnored(".env.example", ".env*\n!.env.example")).toBe(false);
    expect(gitIgnored("apps/web/.env", ".env")).toBe(true);
    expect(gitIgnored(".env", "node_modules")).toBe(false);
  });

  it("finds tables without RLS and wide-open policies", () => {
    const sql = `create table public.profiles (id uuid primary key);\nalter table public.profiles enable row level security;\ncreate table public.orders (id uuid);\ncreate policy "all" on public.orders for update using (true);\ncreate policy "read posts" on public.posts for select using (true);`;
    const ids = rules([{ path: "supabase/migrations/001_init.sql", text: sql }]);
    expect(ids).toContain("vibe.rls-missing");
    expect(ids).toContain("vibe.rls-open-write");
    expect(ids).toContain("vibe.rls-open-read");
    expect(vibeCheck([{ path: "supabase/migrations/001_init.sql", text: sql }]).findings.filter((f) => f.ruleId === "vibe.rls-missing")).toHaveLength(1);
  });

  it("finds open Firebase rules, unverified Stripe webhooks, AI keys in the browser, unauthenticated API writes", () => {
    const ids = rules([
      { path: "firestore.rules", text: "rules_version = '2';\nservice cloud.firestore { match /databases/{db}/documents { match /{d=**} { allow read, write: if true; } } }" },
      { path: "app/api/stripe/webhook/route.ts", text: "import Stripe from 'stripe';\nexport async function POST(req) { const event = await req.json(); if (event.type === 'checkout.session.completed') { await db.update(users).set({ pro: true }); } }" },
      { path: "src/components/Chat.tsx", text: "const openai = new OpenAI({ apiKey: key, dangerouslyAllowBrowser: true });" },
      { path: "app/api/posts/route.ts", text: "export async function DELETE(req) { const { id } = await req.json(); await prisma.post.delete({ where: { id } }); }" },
    ]);
    for (const id of ["vibe.firebase-open", "vibe.stripe-webhook-unverified", "vibe.ai-key-browser", "vibe.api-no-auth"]) expect(ids).toContain(id);
  });

  it("gives a clean project a passing score", () => {
    const r = vibeCheck([
      { path: "package.json", text: '{"dependencies":{"next":"15","@supabase/supabase-js":"2"}}' },
      { path: ".gitignore", text: ".env*\n" },
      { path: ".env.local", text: "SUPABASE_SERVICE_ROLE_KEY=abcdefghijklmnop\n" },
      { path: "supabase/migrations/1.sql", text: "create table public.notes (id uuid, user_id uuid);\nalter table public.notes enable row level security;\ncreate policy \"own\" on public.notes for all using (auth.uid() = user_id);" },
      { path: "app/api/notes/route.ts", text: "export async function POST(req) { const user = await getUser(); if (!user) return new Response(null, { status: 401 }); await sb.from('notes').insert({ user_id: user.id }); }" },
    ]);
    expect(r.findings).toHaveLength(0);
    expect(r.score).toBe(100);
    expect(r.stack).toContain("Supabase");
  });
});

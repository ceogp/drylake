import { type Account, PLAN_LABEL } from "../core/account";
import { type Finding, type TabId, countBySeverity, gradeForScore, scoreFindings, sortFindings } from "../core/findings";
import type { Store } from "../core/store";
import { redactInlineSecrets } from "../review/analyze";
import { diffAgainstPin } from "../mcp/pins";
import type { InboxItem } from "../autopilot/host";
import type { FirewallSnapshot } from "../firewall/host";
import type { VibeRun } from "../vibe/host";
import type { QuantumRun } from "../quantum/host";
import { QUANTUM_DEADLINE } from "../quantum/check";
import type { Annotated, Suppression, summary as learnSummary } from "../learn/engine";

export type ViewExtras = {
  learning?: { summary: ReturnType<typeof learnSummary>; suppressions: Suppression[]; hidden: Record<TabId, Annotated[]> };
  agent?: { enabled: boolean; active: boolean; running: boolean; lastRun?: string; lastError?: string; model: string; endpoint: string; local: boolean; reachable?: boolean; inbox: InboxItem[] };
  firewall?: FirewallSnapshot;
  vibe?: VibeRun;
  vibeBusy?: boolean;
  quantum?: QuantumRun;
  quantumBusy?: boolean;
  /** TLS key exchange of the last DryLake API call, e.g. X25519MLKEM768. */
  keyExchange?: string;
};

const MAX_PER_TAB = 1500;

function tabSummary(findings: Finding[]) {
  const score = scoreFindings(findings);
  return { score, grade: gradeForScore(score), counts: countBySeverity(findings), total: findings.length };
}

function slim(findings: Finding[]) {
  return sortFindings(findings).slice(0, MAX_PER_TAB).map((f) => ({
    id: f.id,
    ruleId: f.ruleId,
    title: f.title,
    severity: f.severity,
    category: f.category,
    message: f.message,
    fix: f.fix,
    evidence: f.evidence ? redactInlineSecrets(f.evidence) : undefined,
    cwe: f.cwe,
    file: f.file,
    line: f.line,
    fixable: f.fixable,
    meta: f.meta,
    status: (f as Annotated).learn?.status,
  }));
}

export function buildViewModel(store: Store, account: Account, activeTab: TabId, mode: "sidebar" | "dashboard", extras: ViewExtras = {}) {
  const code = store.visible(store.code?.findings);
  const mcp = store.visible(store.mcp?.findings);
  const agent = store.visible(store.agent?.findings);
  const all = [...code, ...mcp, ...agent];
  const scanned = Boolean(store.code || store.mcp || store.agent);
  const pins = store.pins;

  return {
    mode,
    activeTab,
    account: {
      signedIn: account.signedIn,
      email: account.email,
      organization: account.organization,
      plan: account.signedIn ? account.plan : "free",
      planLabel: PLAN_LABEL[account.signedIn ? account.plan : "free"],
    },
    busy: store.busy,
    connection: extras.keyExchange ? { keyExchange: extras.keyExchange, postQuantum: /MLKEM|Kyber/i.test(extras.keyExchange) } : null,
    ignoredCount: store.ignored.size,
    learning: extras.learning
      ? {
          ...extras.learning.summary,
          suppressions: extras.learning.suppressions.map((s) => ({ id: s.id, ruleId: s.ruleId, dir: s.dir, source: s.source, reason: s.reason })),
          hiddenCount: Object.values(extras.learning.hidden).reduce((n, l) => n + l.length, 0),
        }
      : null,
    autopilot: extras.agent
      ? { ...extras.agent, inbox: extras.agent.inbox.slice(-30).reverse().map(({ replacement: _r, ...i }) => i) }
      : null,
    firewall: extras.firewall ?? null,
    vibe: extras.vibe
      ? { busy: Boolean(extras.vibeBusy), score: extras.vibe.score, grade: extras.vibe.grade, verdict: extras.vibe.verdict, scannedAt: extras.vibe.scannedAt, files: extras.vibe.files, stack: extras.vibe.stack, checked: extras.vibe.checked, counts: countBySeverity(store.visible(extras.vibe.findings)), findings: slim(store.visible(extras.vibe.findings)) }
      : { busy: Boolean(extras.vibeBusy), score: null, findings: [] as ReturnType<typeof slim> },
    quantum: extras.quantum
      ? { busy: Boolean(extras.quantumBusy), score: extras.quantum.score, grade: extras.quantum.grade, verdict: extras.quantum.verdict, scannedAt: extras.quantum.scannedAt, files: extras.quantum.files, inventory: extras.quantum.inventory, checked: extras.quantum.checked, deadline: QUANTUM_DEADLINE, counts: countBySeverity(store.visible(extras.quantum.findings)), findings: slim(store.visible(extras.quantum.findings)) }
      : { busy: Boolean(extras.quantumBusy), score: null, deadline: QUANTUM_DEADLINE, findings: [] as ReturnType<typeof slim> },
    overall: { ...tabSummary(all), scanned },
    code: store.code
      ? { ...tabSummary(code), scannedAt: store.code.scannedAt, scope: store.code.scope, filesScanned: store.code.filesScanned, truncated: store.code.truncated, findings: slim(code) }
      : null,
    mcp: store.mcp
      ? {
          ...tabSummary(mcp),
          scannedAt: store.mcp.scannedAt,
          configsRead: store.mcp.configsRead,
          findings: slim(mcp),
          servers: store.mcp.servers.map(({ config, risk }) => {
            const live = store.live[config.key];
            const pin = pins[config.key];
            const diff = live && pin && !live.error ? diffAgainstPin(live, pin) : undefined;
            const changed = new Set(diff?.changed.map((c) => c.name) ?? []);
            const added = new Set(diff?.added.map((t) => t.name) ?? []);
            return {
              key: config.key,
              name: config.name,
              client: config.client,
              scope: config.scope,
              projectPath: config.projectPath,
              configPath: config.configPath,
              transport: config.transport,
              launch: redactInlineSecrets(config.url ?? `${config.command ?? ""} ${config.args.join(" ")}`.trim()),
              envKeys: Object.keys(config.env),
              disabled: config.disabled,
              pinned: risk.pinned,
              packageRef: risk.packageRef,
              capabilities: risk.capabilities,
              severity: risk.severity,
              issueCount: mcp.filter((f) => f.meta?.serverKey === config.key).length,
              approval: pin ? { approvedAt: pin.approvedAt, approvedBy: pin.approvedBy, owner: pin.owner } : null,
              live: live
                ? {
                    inspectedAt: live.inspectedAt,
                    error: live.error,
                    serverVersion: live.serverVersion,
                    tools: live.tools.map((t) => ({
                      name: t.name,
                      description: t.description.length > 400 ? `${t.description.slice(0, 400)}…` : t.description,
                      fingerprint: t.fingerprint,
                      status: !pin ? "unreviewed" : changed.has(t.name) ? "changed" : added.has(t.name) ? "new" : "approved",
                    })),
                  }
                : null,
            };
          }),
        }
      : null,
    agent: store.agent ? { ...tabSummary(agent), scannedAt: store.agent.scannedAt, findings: slim(agent), extra: store.agent.extra } : null,
  };
}

export type ViewModel = ReturnType<typeof buildViewModel>;

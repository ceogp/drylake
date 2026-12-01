import { createHash } from "node:crypto";

import { type Finding, SEVERITY_ORDER } from "../core/findings";

/**
 * DryLake's learning engine. Every decision a user makes (fix, ignore, approve, agree with the agent)
 * is recorded locally. From that history DryLake:
 *  - learns where a rule is noise for this user/project and hides those findings (with undo),
 *  - ranks findings by what the user actually fixes,
 *  - tracks each finding across scans (new / recurring / came back after a fix),
 *  - gives the AI agent the user's past decisions as examples.
 * Pure functions + a plain JSON state, so it is fully testable and never leaves the machine.
 */

export type DecisionAction = "fixed" | "ai_fixed" | "ignored" | "false_positive" | "confirmed" | "approved";

export type Decision = {
  ruleId: string;
  action: DecisionAction;
  file?: string;
  dir?: string;
  fingerprint?: string;
  reason?: string;
  at: string;
  /** Short redacted evidence, used as an example for the agent. */
  evidence?: string;
};

export type Suppression = {
  id: string;
  ruleId: string;
  /** Directory prefix ("" = whole project). */
  dir: string;
  source: "learned" | "user";
  reason: string;
  createdAt: string;
};

export type HistoryEntry = { ruleId: string; tab?: string; file?: string; firstSeen: string; lastSeen: string; fixedAt?: string; timesSeen: number; regressions: number };

export type LearningState = {
  version: 1;
  decisions: Decision[];
  suppressions: Suppression[];
  history: Record<string, HistoryEntry>;
  stats: { scans: number; hiddenByLearning: number; regressionsCaught: number };
};

export type Annotated = Finding & {
  learn?: {
    status: "new" | "recurring" | "regressed";
    hiddenBy?: string;
    relevance: number;
    lowSignal: boolean;
  };
};

export const LEARN_AFTER_IGNORES = 2;
const MAX_DECISIONS = 2000;

export function emptyState(): LearningState {
  return { version: 1, decisions: [], suppressions: [], history: {}, stats: { scans: 0, hiddenByLearning: 0, regressionsCaught: 0 } };
}

export function dirOf(file?: string) {
  if (!file) return "";
  const norm = file.replace(/\\/g, "/");
  const i = norm.lastIndexOf("/");
  return i > 0 ? norm.slice(0, i) : "";
}

/** Location-independent identity: rule + file + normalized evidence (survives line moves). */
export function fingerprint(f: Pick<Finding, "ruleId" | "file" | "evidence" | "id">) {
  const ev = (f.evidence ?? f.id).replace(/\s+/g, " ").trim().slice(0, 200);
  return createHash("sha1").update(`${f.ruleId}|${f.file ?? ""}|${ev}`).digest("hex").slice(0, 16);
}

/** Per-rule usefulness for this user: Laplace-smoothed share of findings they act on. */
export function ruleRelevance(state: LearningState, ruleId: string) {
  let acted = 0;
  let dismissed = 0;
  for (const d of state.decisions) {
    if (d.ruleId !== ruleId) continue;
    if (d.action === "fixed" || d.action === "ai_fixed" || d.action === "confirmed" || d.action === "approved") acted++;
    if (d.action === "ignored" || d.action === "false_positive") dismissed++;
  }
  return { relevance: (acted + 1) / (acted + dismissed + 2), acted, dismissed };
}

function matchesSuppression(f: Finding, s: Suppression) {
  if (s.ruleId !== f.ruleId) return false;
  if (!s.dir) return true;
  const file = (f.file ?? "").replace(/\\/g, "/");
  return file === s.dir || file.startsWith(`${s.dir}/`);
}

/** Record a decision. Returns any suppression the engine learned from it (to tell the user). */
export function recordDecision(state: LearningState, d: Omit<Decision, "at" | "dir"> & { at?: string }): Suppression | undefined {
  const decision: Decision = { ...d, dir: dirOf(d.file), at: d.at ?? new Date().toISOString() };
  state.decisions.push(decision);
  if (state.decisions.length > MAX_DECISIONS) state.decisions.splice(0, state.decisions.length - MAX_DECISIONS);

  if ((d.action === "fixed" || d.action === "ai_fixed") && d.fingerprint) {
    const h = state.history[d.fingerprint];
    if (h) h.fixedAt = decision.at;
  }

  if (d.action !== "ignored" && d.action !== "false_positive") return undefined;
  // Learn: the same rule dismissed repeatedly in the same folder is noise there.
  const dir = decision.dir ?? "";
  const sameSpot = state.decisions.filter((x) => x.ruleId === d.ruleId && (x.dir ?? "") === dir && (x.action === "ignored" || x.action === "false_positive"));
  const acted = state.decisions.some((x) => x.ruleId === d.ruleId && (x.dir ?? "") === dir && (x.action === "fixed" || x.action === "ai_fixed" || x.action === "confirmed"));
  if (sameSpot.length >= LEARN_AFTER_IGNORES && !acted && !state.suppressions.some((s) => s.ruleId === d.ruleId && s.dir === dir)) {
    const s: Suppression = {
      id: `learned:${d.ruleId}:${dir}`,
      ruleId: d.ruleId,
      dir,
      source: "learned",
      reason: `You dismissed "${d.ruleId}" ${sameSpot.length} times in ${dir || "this project"} and never fixed it there.`,
      createdAt: decision.at,
    };
    state.suppressions.push(s);
    return s;
  }
  return undefined;
}

export function addUserSuppression(state: LearningState, ruleId: string, dir: string, reason: string): Suppression {
  const s: Suppression = { id: `user:${ruleId}:${dir}`, ruleId, dir, source: "user", reason, createdAt: new Date().toISOString() };
  state.suppressions = [...state.suppressions.filter((x) => x.id !== s.id), s];
  return s;
}

export function removeSuppression(state: LearningState, id: string) {
  state.suppressions = state.suppressions.filter((s) => s.id !== id);
}

/**
 * Apply what DryLake has learned to a fresh scan: track history, hide learned noise, rank by relevance.
 * Returns visible findings (sorted) plus the ones hidden by learning (so the UI can show/undo them).
 */
export function applyLearning(state: LearningState, findings: Finding[], now = new Date().toISOString(), scannedFiles?: Set<string>, tab?: string) {
  const visible: Annotated[] = [];
  const hidden: Annotated[] = [];
  let regressions = 0;
  for (const f of findings) {
    const fp = fingerprint(f);
    const h = state.history[fp];
    let status: "new" | "recurring" | "regressed" = "new";
    if (!h) {
      state.history[fp] = { ruleId: f.ruleId, tab: f.tab, file: f.file, firstSeen: now, lastSeen: now, timesSeen: 1, regressions: 0 };
    } else {
      status = h.fixedAt && h.fixedAt > h.lastSeen ? "regressed" : "recurring";
      if (status === "regressed") {
        h.regressions += 1;
        h.fixedAt = undefined;
        regressions++;
      }
      h.lastSeen = now;
      h.timesSeen += 1;
    }
    const { relevance, acted, dismissed } = ruleRelevance(state, f.ruleId);
    const sup = state.suppressions.find((s) => matchesSuppression(f, s));
    const a: Annotated = { ...f, learn: { status, relevance, lowSignal: dismissed >= 5 && relevance < 0.2 && acted === 0, hiddenBy: sup?.id } };
    (sup && status !== "regressed" ? hidden : visible).push(a);
  }
  visible.sort((a, b) => {
    const s = SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity);
    if (s !== 0) return s;
    if (a.learn!.status === "regressed" !== (b.learn!.status === "regressed")) return a.learn!.status === "regressed" ? -1 : 1;
    return b.learn!.relevance - a.learn!.relevance;
  });
  // Implicit learning: a finding that was open in a re-scanned file and is now gone was fixed by the user.
  let implicitFixes = 0;
  if (scannedFiles) {
    const seen = new Set(findings.map((f) => fingerprint(f)));
    for (const [fp, h] of Object.entries(state.history)) {
      // Only infer fixes within the same kind of scan: a code scan says nothing about agent-config findings in the same file.
      if (h.fixedAt || seen.has(fp) || !h.file || !scannedFiles.has(h.file) || (tab && h.tab && h.tab !== tab)) continue;
      h.fixedAt = now;
      implicitFixes++;
      state.decisions.push({ ruleId: h.ruleId, action: "fixed", file: h.file, dir: dirOf(h.file), fingerprint: fp, reason: "resolved between scans", at: now });
    }
  }
  state.stats.scans += 1;
  state.stats.hiddenByLearning = hidden.length;
  state.stats.regressionsCaught += regressions;
  return { visible, hidden, regressions, implicitFixes };
}

/** The user's most relevant past decisions for a rule, as short examples for the agent prompt. */
export function examplesFor(state: LearningState, ruleId: string, limit = 4) {
  return state.decisions
    .filter((d) => d.ruleId === ruleId && d.evidence)
    .slice(-limit)
    .map((d) => `- ${d.action === "ignored" || d.action === "false_positive" ? "User said NOT a real issue" : "User treated as REAL and fixed it"}: ${d.evidence}${d.reason ? ` (reason: ${d.reason})` : ""}`);
}

export function summary(state: LearningState) {
  const learned = state.suppressions.filter((s) => s.source === "learned").length;
  const rules = new Set(state.decisions.map((d) => d.ruleId)).size;
  return {
    decisions: state.decisions.length,
    rulesTuned: rules,
    learnedSuppressions: learned,
    userSuppressions: state.suppressions.length - learned,
    hiddenNow: state.stats.hiddenByLearning,
    regressionsCaught: state.stats.regressionsCaught,
    scans: state.stats.scans,
  };
}

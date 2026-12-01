import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import * as vscode from "vscode";

import type { Finding, TabId } from "../core/findings";
import {
  type Annotated,
  type DecisionAction,
  type LearningState,
  type Suppression,
  addUserSuppression,
  applyLearning,
  dirOf,
  emptyState,
  examplesFor,
  fingerprint,
  recordDecision,
  removeSuppression,
  summary,
} from "./engine";

export const DRYLAKE_HOME = () => path.join(os.homedir(), ".drylake");
const FILE = () => path.join(DRYLAKE_HOME(), "learning.json");

/** Loads/saves the shared learning file (~/.drylake/learning.json), used by the extension and the MCP server. */
export class LearningService implements vscode.Disposable {
  private state: LearningState;
  private readonly emitter = new vscode.EventEmitter<void>();
  readonly onDidChange = this.emitter.event;
  hidden: Record<TabId, Annotated[]> = { code: [], mcp: [], agent: [] };

  constructor() {
    this.state = this.load();
  }

  private load(): LearningState {
    try {
      const s = JSON.parse(readFileSync(FILE(), "utf8")) as LearningState;
      return s && s.version === 1 ? s : emptyState();
    } catch {
      return emptyState();
    }
  }

  private save() {
    try {
      mkdirSync(DRYLAKE_HOME(), { recursive: true });
      const tmp = `${FILE()}.tmp`;
      writeFileSync(tmp, JSON.stringify(this.state));
      renameSync(tmp, FILE());
    } catch {
      /* best effort */
    }
    this.emitter.fire();
  }

  /** Apply learning to a fresh scan of one tab. Returns what to show; keeps hidden ones for the UI. */
  apply(tab: TabId, findings: Finding[], scannedFiles?: Set<string>): { visible: Annotated[]; implicitFixes: number; regressions: number } {
    this.state = this.load(); // pick up anything the MCP server learned
    const r = applyLearning(this.state, findings, new Date().toISOString(), scannedFiles, tab);
    this.hidden[tab] = r.hidden;
    this.save();
    return { visible: r.visible, implicitFixes: r.implicitFixes, regressions: r.regressions };
  }

  record(finding: Finding, action: DecisionAction, reason?: string): Suppression | undefined {
    const learned = recordDecision(this.state, {
      ruleId: finding.ruleId,
      action,
      file: finding.file,
      fingerprint: fingerprint(finding),
      evidence: finding.evidence?.slice(0, 200),
      reason,
    });
    this.save();
    return learned;
  }

  suppress(finding: Finding, scope: "folder" | "project", reason: string) {
    const s = addUserSuppression(this.state, finding.ruleId, scope === "folder" ? dirOf(finding.file) : "", reason);
    this.save();
    return s;
  }

  undo(id: string) {
    removeSuppression(this.state, id);
    this.save();
  }

  examples(ruleId: string) {
    return examplesFor(this.state, ruleId);
  }

  get suppressions() {
    return this.state.suppressions;
  }

  get summary() {
    return summary(this.state);
  }

  dispose() {
    this.emitter.dispose();
  }
}

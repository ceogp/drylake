import { describe, it } from "node:test";
import { expect } from "./expect";

import { analyzeText } from "../review/analyze";
import { applyLearning, emptyState, examplesFor, recordDecision, ruleRelevance, summary } from "../learn/engine";

const t = (n: number) => new Date(Date.UTC(2026, 11, 1, 0, n)).toISOString();

describe("learning engine: it improves every time you use it", () => {
  it("learns to hide a rule the user keeps dismissing in one folder, but not elsewhere", () => {
    const s = emptyState();
    const a = analyzeText("media/app.js", "el.innerHTML = render(state);")[0];
    const b = analyzeText("media/panel.js", "box.innerHTML = view();")[0];
    const elsewhere = analyzeText("src/page.js", "div.innerHTML = userInput;")[0];
    expect(recordDecision(s, { ruleId: a.ruleId, action: "ignored", file: a.file, evidence: a.evidence })).toBe(undefined);
    const learned = recordDecision(s, { ruleId: b.ruleId, action: "ignored", file: b.file, evidence: b.evidence });
    expect(learned?.dir).toBe("media");
    const { visible, hidden } = applyLearning(s, [a, b, elsewhere], t(1));
    expect(hidden.map((f) => f.file)).toEqual(["media/app.js", "media/panel.js"]);
    expect(visible.map((f) => f.file)).toEqual(["src/page.js"]);
  });

  it("does not learn to hide a rule the user has fixed in that folder", () => {
    const s = emptyState();
    recordDecision(s, { ruleId: "js.eval", action: "fixed", file: "src/a.ts" });
    recordDecision(s, { ruleId: "js.eval", action: "ignored", file: "src/b.ts" });
    expect(recordDecision(s, { ruleId: "js.eval", action: "ignored", file: "src/c.ts" })).toBe(undefined);
  });

  it("ranks rules the user acts on above rules they dismiss, within a severity", () => {
    const s = emptyState();
    for (let i = 0; i < 3; i++) recordDecision(s, { ruleId: "js.weak-hash", action: "ignored", file: `x${i}/a.ts` });
    recordDecision(s, { ruleId: "js.insecure-random", action: "fixed", file: "y/a.ts" });
    expect(ruleRelevance(s, "js.insecure-random").relevance).toBeGreaterThan(ruleRelevance(s, "js.weak-hash").relevance);
    const findings = analyzeText("src/s.ts", "const h = crypto.createHash('md5');\nconst token = Math.random().toString(36);");
    const { visible } = applyLearning(s, findings, t(1));
    expect(visible.map((f) => f.ruleId)).toEqual(["js.insecure-random", "js.weak-hash"]);
  });

  it("learns implicit fixes from re-scans and flags regressions when a bug comes back", () => {
    const s = emptyState();
    const bug = analyzeText("src/run.ts", "exec(`git log ${branch}`);")[0];
    expect(applyLearning(s, [bug], t(1), new Set(["src/run.ts"])).visible[0].learn?.status).toBe("new");
    expect(applyLearning(s, [bug], t(2), new Set(["src/run.ts"])).visible[0].learn?.status).toBe("recurring");
    const fixed = applyLearning(s, [], t(3), new Set(["src/run.ts"]));
    expect(fixed.implicitFixes).toBe(1);
    expect(s.decisions.at(-1)?.action).toBe("fixed");
    const back = applyLearning(s, [bug], t(4), new Set(["src/run.ts"]));
    expect(back.regressions).toBe(1);
    expect(back.visible[0].learn?.status).toBe("regressed");
    expect(summary(s).regressionsCaught).toBe(1);
  });

  it("never infers a fix across scan types (code scan vs agent-config findings in the same file)", () => {
    const s = emptyState();
    const agentFinding = { id: "a1", tab: "agent" as const, ruleId: "agent.script-skips-approval", title: "t", severity: "high" as const, category: "c", message: "m", fix: "f", file: "package.json", fixable: true, evidence: "claude --dangerously-skip-permissions" };
    applyLearning(s, [agentFinding], t(1), undefined, "agent");
    applyLearning(s, [], t(2), new Set(["package.json"]), "code"); // code scan of the same file
    const again = applyLearning(s, [agentFinding], t(3), undefined, "agent");
    expect(again.visible[0].learn?.status).toBe("recurring");
    expect(again.regressions).toBe(0);
  });

  it("gives the agent the user's past decisions as examples", () => {
    const s = emptyState();
    recordDecision(s, { ruleId: "js.innerhtml", action: "false_positive", file: "a/b.js", evidence: "el.innerHTML = escapeHtml(x)", reason: "escaped" });
    const ex = examplesFor(s, "js.innerhtml");
    expect(ex[0]).toContain("NOT a real issue");
    expect(ex[0]).toContain("escaped");
  });
});

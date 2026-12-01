import { describe, it } from "node:test";
import { expect } from "./expect";

import { analyzeText, codeWindow, redactInlineSecrets } from "../review/analyze";
import { languageForPath } from "../review/rules";
import { scoreFindings } from "../core/findings";

const ids = (path: string, text: string) => analyzeText(path, text).map((f) => f.ruleId);

describe("code review rules", () => {
  it("detects language from path", () => {
    expect(languageForPath("src/a.tsx")).toBe("js");
    expect(languageForPath("Dockerfile")).toBe("docker");
    expect(languageForPath("infra/main.tf")).toBe("tf");
    expect(languageForPath("README.md")).toBe("other");
  });

  it("flags command injection, SQL injection and eval in JS", () => {
    expect(ids("src/a.ts", "exec(`git log ${branch}`)")).toContain("js.command-injection");
    expect(ids("src/a.ts", "db.query(`SELECT * FROM users WHERE id = ${id}`)")).toContain("js.sql-injection");
    expect(ids("src/a.ts", "const r = eval(userInput)")).toContain("js.eval");
    expect(ids("src/a.ts", "fs.readFileSync(path.join(root, req.query.file))")).toContain("js.path-traversal");
    expect(ids("src/a.ts", "await fetch(req.body.url)")).toContain("js.ssrf");
  });

  it("does not flag safe equivalents", () => {
    expect(ids("src/a.ts", "execFile('git', ['log', branch])")).not.toContain("js.command-injection");
    expect(ids("src/a.ts", "db.query('SELECT * FROM users WHERE id = $1', [id])")).not.toContain("js.sql-injection");
    expect(ids("src/a.ts", "const re = /a(b)/; re.exec(text)")).not.toContain("js.command-injection");
    expect(ids("src/a.ts", "el.textContent = name")).toHaveLength(0);
  });

  it("flags Python deserialization, shell=True and TLS off", () => {
    const text = [
      "data = pickle.loads(blob)",
      "subprocess.run(cmd, shell=True)",
      "requests.get(url, verify=False)",
      "cfg = yaml.load(f)",
      "ok = yaml.load(f, Loader=yaml.SafeLoader)",
    ].join("\n");
    const found = analyzeText("app/x.py", text);
    expect(found.map((f) => f.ruleId)).toEqual(["py.pickle", "py.shell-true", "py.requests-verify-false", "py.yaml-load"]);
  });

  it("finds keys and never puts the full value in evidence", () => {
    const key = "AKIA" + "IOSFODNN7EXAMPL3"; // fake, split so it is not a key-shaped literal
    const found = analyzeText("src/config.ts", `const k = "${key}";`);
    expect(found[0].ruleId).toBe("secret.aws-access-key");
    expect(found[0].severity).toBe("critical");
    expect(found[0].evidence).not.toContain(key);
  });

  it("ignores placeholder credentials but flags real-looking ones", () => {
    expect(ids("src/a.ts", 'const password = "changeme"')).not.toContain("secret.hardcoded-credential");
    expect(ids("src/a.ts", 'const apiKey = process.env.API_KEY')).toHaveLength(0);
    const found = analyzeText("src/a.ts", 'const apiKey = "q8Zr2LxP0vT7mWn4Ks9d"');
    expect(found.map((f) => f.ruleId)).toContain("secret.hardcoded-credential");
    expect(found[0].evidence).not.toContain("q8Zr2LxP0vT7mWn4Ks9d");
  });

  it("ignores code patterns that are only text inside string literals", () => {
    expect(ids("src/a.ts", 'const help = "eval() runs any string as code";')).toHaveLength(0);
    expect(ids("src/a.ts", "log(`never call exec(cmd) here`)")).toHaveLength(0);
    expect(ids("src/a.ts", "const x = `${eval(input)}`")).toContain("js.eval");
    expect(ids("src/a.ts", 'prisma.$queryRawUnsafe("SELECT 1")')).toHaveLength(0);
    expect(ids("src/a.ts", "prisma.$queryRawUnsafe(sql)")).toContain("js.prisma-raw-unsafe");
    expect(ids("src/a.ts", "el.innerHTML = escapeHtml(msg)")).toHaveLength(0);
  });

  it("respects drylake-ignore comments", () => {
    expect(ids("src/a.ts", "eval(x) // drylake-ignore")).toHaveLength(0);
    expect(ids("src/a.ts", "// drylake-ignore-next-line\neval(x)")).toHaveLength(0);
  });

  it("skips code rules in comments and lowers severity in tests", () => {
    expect(ids("src/a.ts", "// eval(userInput) is bad")).toHaveLength(0);
    const t = analyzeText("src/__tests__/a.test.ts", "eval(x)");
    expect(t[0].severity).toBe("medium");
  });

  it("flags GitHub Actions script injection and unpinned actions", () => {
    const wf = [
      "on:",
      "  pull_request_target:",
      "jobs:",
      "  a:",
      "    steps:",
      "      - uses: tj-actions/changed-files@v45",
      "      - uses: actions/checkout@v4",
      '      - run: echo "${{ github.event.pull_request.title }}"',
    ].join("\n");
    const found = ids(".github/workflows/ci.yml", wf);
    expect(found).toContain("gha.pull-request-target");
    expect(found).toContain("gha.unpinned-action");
    expect(found).toContain("gha.script-injection");
    expect(found.filter((x) => x === "gha.unpinned-action")).toHaveLength(1);
  });

  it("redacts secrets in the code window sent to an AI", () => {
    const text = 'const a = 1;\nconst password = "Zx9!kLm2Qp7Rt4Vw";\nconst db = "postgres://admin:hunter2pass@db:5432/app";';
    const w = codeWindow(text, 2, 5);
    expect(w.code).not.toContain("Zx9!kLm2Qp7Rt4Vw");
    expect(w.code).not.toContain("hunter2pass");
    expect(redactInlineSecrets("ghp_" + "a".repeat(36))).not.toContain("a".repeat(36));
  });

  it("scores clean code 100 and drops with findings", () => {
    expect(scoreFindings([])).toBe(100);
    const many = analyzeText("src/a.ts", Array.from({ length: 5 }, () => "eval(x)").join("\n"));
    expect(scoreFindings(many)).toBeLessThan(80);
    const critical = analyzeText("src/a.ts", `const k = "${"AKIA" + "IOSFODNN7EXAMPL3"}";`);
    expect(scoreFindings(critical)).toBeLessThan(50);
  });
});

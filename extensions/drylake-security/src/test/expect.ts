import assert from "node:assert/strict";

/** Small expect() so tests run on node:test (vitest is not installable on every machine). */
type Matcher = { __arrayContaining: unknown[] };

function matches(actual: unknown, expected: unknown): boolean {
  if (expected && typeof expected === "object" && "__arrayContaining" in (expected as object)) {
    const wanted = (expected as Matcher).__arrayContaining;
    return Array.isArray(actual) && wanted.every((w) => actual.some((a) => matches(a, w)));
  }
  try {
    assert.deepStrictEqual(actual, expected);
    return true;
  } catch {
    return false;
  }
}

function build(actual: unknown, negate: boolean) {
  const check = (ok: boolean, message: string) => {
    if (negate ? ok : !ok) assert.fail(`${negate ? "Expected NOT: " : "Expected: "}${message}\nActual: ${JSON.stringify(actual, null, 2)?.slice(0, 1200)}`);
  };
  return {
    toBe: (e: unknown) => check(Object.is(actual, e), `toBe ${JSON.stringify(e)}`),
    toEqual: (e: unknown) => check(matches(actual, e), `toEqual ${JSON.stringify(e)?.slice(0, 600)}`),
    toContain: (e: unknown) => check(typeof actual === "string" ? actual.includes(String(e)) : Array.isArray(actual) && actual.includes(e), `toContain ${JSON.stringify(e)}`),
    toHaveLength: (n: number) => check((actual as { length?: number })?.length === n, `toHaveLength ${n}`),
    toBeLessThan: (n: number) => check(typeof actual === "number" && actual < n, `toBeLessThan ${n}`),
    toBeGreaterThan: (n: number) => check(typeof actual === "number" && actual > n, `toBeGreaterThan ${n}`),
    toMatch: (re: RegExp) => check(typeof actual === "string" && re.test(actual), `toMatch ${re}`),
    toBeTruthy: () => check(Boolean(actual), "toBeTruthy"),
  };
}

export function expect(actual: unknown) {
  return { ...build(actual, false), not: build(actual, true) };
}

expect.arrayContaining = (items: unknown[]): Matcher => ({ __arrayContaining: items });

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isParseError, parseReplay } from "@/lib/replay";

const sample = readFileSync(join(__dirname, "../fixtures/sample-battle.txt"), "utf8");

describe("performance (PRD §10)", () => {
  it("parses a ~600-line log with snapshots in under 50 ms", () => {
    const big = Array.from({ length: 4 }, () => sample).join("\n");
    expect(big.split("\n").length).toBeGreaterThanOrEqual(600);
    parseReplay(big); // warm up JIT
    // Fastest of several runs: other processes (dev server, e2e builds, parallel test workers)
    // can only add wall-clock time, so the minimum is the parser's real cost.
    let ms = Infinity;
    for (let i = 0; i < 7; i++) {
      const t0 = performance.now();
      const r = parseReplay(big);
      ms = Math.min(ms, performance.now() - t0);
      expect(isParseError(r)).toBe(false);
    }
    expect(ms).toBeLessThan(50);
  });

  it("seeking is an array lookup: every step carries its own snapshot", () => {
    const r = parseReplay(sample);
    if (isParseError(r)) throw new Error(r.error);
    for (const step of r.steps) expect(step.state.players).toBeDefined();
    expect(Object.isFrozen(r.steps[0]!.state)).toBe(true);
  });
});

describe("lib/replay purity (PRD §5)", () => {
  it("imports nothing from React, Next, the DOM layer or Node", () => {
    const dir = join(__dirname, "../../src/lib/replay");
    for (const f of readdirSync(dir).filter((f) => f.endsWith(".ts"))) {
      const src = readFileSync(join(dir, f), "utf8");
      const imports = [...src.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]);
      for (const spec of imports) expect(spec, `${f} imports ${spec}`).toMatch(/^(\.\/|immer$)/);
    }
  });
});

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isParseError, parseReplay } from "@/lib/replay";
import type { PlayerState } from "@/lib/replay/types";

const dir = join(__dirname, "../fixtures");
const files = readdirSync(dir)
  .filter((f) => /^real-.*\.txt$/.test(f))
  .sort();

describe("real fixtures", () => {
  if (files.length === 0) {
    it.skip("no tests/fixtures/real-*.txt files yet", () => {});
    return;
  }

  describe.each(files)("%s", (file) => {
    const text = readFileSync(join(dir, file), "utf8");

    it("parses without throwing and returns a Replay", () => {
      expect(() => parseReplay(text)).not.toThrow();
      const r = parseReplay(text);
      expect(isParseError(r)).toBe(false);
    });

    it("keeps every snapshot sane", () => {
      const r = parseReplay(text);
      if (isParseError(r)) throw new Error(r.error);
      expect(r.steps.length).toBeGreaterThan(0);
      for (const s of r.steps) {
        for (const p of Object.values(s.state.players) as PlayerState[]) {
          expect(p.prizesLeft).toBeGreaterThanOrEqual(0);
          expect(p.prizesLeft).toBeLessThanOrEqual(6);
          expect(p.bench.length).toBeLessThanOrEqual(8);
          expect(p.handEstimate).toBeGreaterThanOrEqual(0);
          for (const m of [...(p.active ? [p.active] : []), ...p.bench]) {
            expect(m.damage).toBeGreaterThanOrEqual(0);
          }
        }
      }
    });

    it("unknown lines (snapshot)", () => {
      const r = parseReplay(text);
      if (isParseError(r)) throw new Error(r.error);
      expect(r.diagnostics.unknownLines).toMatchSnapshot();
    });
  });
});

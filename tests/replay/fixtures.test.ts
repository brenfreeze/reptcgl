import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// M1 smoke test: the golden fixture is present and readable. Parser tests arrive in M2.
describe("fixtures", () => {
  it("sample-battle.txt starts at Setup and contains turn headers", () => {
    const text = readFileSync(join(__dirname, "../fixtures/sample-battle.txt"), "utf8");
    expect(text.startsWith("Setup")).toBe(true);
    expect(text.match(/^Turn # \d+ - .+'s Turn$/gm)).toHaveLength(8);
  });
});

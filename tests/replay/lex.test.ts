import { describe, expect, it } from "vitest";
import lex, { BULLET } from "@/lib/replay/lex";

describe("lex", () => {
  it("gives top-level lines depth 0", () => {
    expect(lex("Turn 1")).toEqual([{ text: "Turn 1", depth: 0, lineNo: 1 }]);
  });

  it("treats a leading dash bullet as depth 1 and strips it", () => {
    expect(lex("- foo")).toEqual([{ text: "foo", depth: 1, lineNo: 1 }]);
  });

  it("treats indented bullet as depth 2", () => {
    expect(lex("   • a, b")).toEqual([{ text: "a, b", depth: 2, lineNo: 1 }]);
  });

  it.each(["•", "-", "*", "◦", "·", "–", "▪"])("strips bullet glyph %s", (glyph) => {
    expect(lex(`${glyph} item`)).toEqual([{ text: "item", depth: 1, lineNo: 1 }]);
  });

  it("caps depth at 3", () => {
    expect(lex("            • deep")).toEqual([{ text: "deep", depth: 3, lineNo: 1 }]);
  });

  it("maps indentation without a bullet to depth", () => {
    expect(lex("   x")[0]?.depth).toBe(1);
    expect(lex(" x")[0]?.depth).toBe(1);
    expect(lex("      x")[0]?.depth).toBe(2);
  });

  it("normalizes CRLF and lone CR and keeps line numbers", () => {
    const out = lex("a\r\n\r\nb\rc\n");
    expect(out).toEqual([
      { text: "a", depth: 0, lineNo: 1 },
      { text: "b", depth: 0, lineNo: 3 },
      { text: "c", depth: 0, lineNo: 4 },
    ]);
  });

  it("counts a tab as 3 spaces", () => {
    expect(lex("\tfoo")[0]?.depth).toBe(1);
    expect(lex("\t\tfoo")[0]?.depth).toBe(2);
  });

  it("counts NBSP leading whitespace", () => {
    expect(lex("   foo")[0]?.depth).toBe(1);
    expect(lex("      foo")[0]?.depth).toBe(2);
  });

  it("drops blank lines and bullet-only lines", () => {
    expect(lex("\n   \n•\n- \nkeep")).toEqual([{ text: "keep", depth: 0, lineNo: 5 }]);
  });

  it("trims trailing spaces from text", () => {
    expect(lex("hello   ")).toEqual([{ text: "hello", depth: 0, lineNo: 1 }]);
  });

  it("does not treat mid-line ' - ' as a bullet", () => {
    expect(lex("Turn # 1 - Alice's Turn")).toEqual([
      { text: "Turn # 1 - Alice's Turn", depth: 0, lineNo: 1 },
    ]);
  });

  it("exports BULLET as a regex", () => {
    expect(BULLET.test("• x")).toBe(true);
  });
});

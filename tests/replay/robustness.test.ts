import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isParseError, parseReplay } from "@/lib/replay";

const NO_PLAYERS =
  "Couldn't find two players in that text. Paste the whole log, starting from the Setup section.";

const sample = readFileSync(join(__dirname, "../fixtures/sample-battle.txt"), "utf8");
const lines = sample.split("\n");

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: T[], rand: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const a = out[i] as T;
    out[i] = out[j] as T;
    out[j] = a;
  }
  return out;
}

function expectSafe(text: string) {
  let result: ReturnType<typeof parseReplay> | undefined;
  expect(() => {
    result = parseReplay(text);
  }).not.toThrow();
  expect(result).toBeDefined();
  if (result && !isParseError(result)) {
    expect(Array.isArray(result.steps)).toBe(true);
    result.steps.forEach((s, i) => expect(s.index).toBe(i));
  }
  return result;
}

describe("robustness", () => {
  it("empty string is a ParseError", () => {
    expect(expectSafe("")).toEqual({ error: NO_PLAYERS });
  });

  it("whitespace only is a ParseError", () => {
    expect(expectSafe("   \n\t\n  \r\n ")).toEqual({ error: NO_PLAYERS });
  });

  it("a single player is a ParseError", () => {
    const r = expectSafe(
      "Setup\nAlice won the coin toss.\nAlice drew 7 cards for the opening hand.",
    );
    expect(r).toEqual({ error: NO_PLAYERS });
  });

  it("random unicode never throws", () => {
    const rand = mulberry32(7);
    for (let n = 0; n < 50; n++) {
      let s = "";
      const len = Math.floor(rand() * 200);
      for (let i = 0; i < len; i++) s += String.fromCodePoint(Math.floor(rand() * 0x2fff) + 1);
      expectSafe(s);
    }
    expectSafe("Ünï cødé 🎴 Pokémon's — “quotes” • ◦ · ​﻿\n‮  \t- ");
  });

  it("regex-special player names never throw", () => {
    const text = [
      "Setup",
      "A.*(B won the coin toss.",
      "A.*(B decided to go first.",
      "C+? [x] drew 7 cards for the opening hand.",
      "A.*(B played Pikachu to the Active Spot.",
    ].join("\n");
    expectSafe(text);
  });

  it("the sample truncated at every 7th line never throws", () => {
    for (let n = 0; n <= lines.length; n += 7) {
      expectSafe(lines.slice(0, n).join("\n"));
    }
  });

  it("truncating mid-line never throws", () => {
    for (let n = 0; n <= sample.length; n += 97) expectSafe(sample.slice(0, n));
  });

  it("lines shuffled with a seeded PRNG never throw", () => {
    for (let seed = 1; seed <= 25; seed++) {
      expectSafe(shuffled(lines, mulberry32(seed)).join("\n"));
    }
  });

  it("CRLF line endings parse the same as LF", () => {
    const a = parseReplay(sample);
    const b = parseReplay(sample.replace(/\n/g, "\r\n"));
    expect(isParseError(a)).toBe(false);
    expect(isParseError(b)).toBe(false);
    if (!isParseError(a) && !isParseError(b)) {
      expect(b.steps.map((s) => s.action)).toEqual(a.steps.map((s) => s.action));
    }
  });
});

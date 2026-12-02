import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { chanceAtLeastOne, readPlayer, type CardRead } from "@/lib/replay";
import { parse, parseText } from "./helpers";

const card = (cards: CardRead[], name: string) => cards.find((c) => c.name === name);

describe("chanceAtLeastOne (hypergeometric)", () => {
  it("matches hand-computed values", () => {
    expect(chanceAtLeastOne(0, 5, 40)).toBe(0);
    expect(chanceAtLeastOne(1, 0, 40)).toBe(0);
    expect(chanceAtLeastOne(1, 1, 40)).toBeCloseTo(1 / 40);
    expect(chanceAtLeastOne(4, 7, 60)).toBeCloseTo(
      1 - (56 * 55 * 54 * 53 * 52 * 51 * 50) / (60 * 59 * 58 * 57 * 56 * 55 * 54),
    );
    expect(chanceAtLeastOne(3, 5, 6)).toBe(1); // more copies than non-copies left
  });
});

describe("readPlayer", () => {
  it("named cards in hand are known until they're played", () => {
    const r = parse([
      "Bob played Pikachu to the Active Spot.",
      "Bob played Poké Pad.",
      "- Bob drew Eevee.",
      "- Bob shuffled their deck.",
    ]);
    const now = readPlayer(r, r.steps.length - 1, "Bob")!;
    expect(now.handKnown).toEqual(["Eevee"]);
    expect(card(now.cards, "Eevee")).toMatchObject({
      seen: 1,
      visible: 1,
      inHand: 1,
      hiddenMin: 0,
    });
    const played = parse([
      "Bob played Pikachu to the Active Spot.",
      "Bob played Poké Pad.",
      "- Bob drew Eevee.",
      "Bob played Eevee to the Bench.",
    ]);
    const after = readPlayer(played, played.steps.length - 1, "Bob")!;
    expect(after.handKnown).toEqual([]);
    expect(card(after.cards, "Eevee")).toMatchObject({ seen: 1, visible: 1, inHand: 0 });
  });

  it("revealed cards shuffled back are known to be hidden; odds use the unnamed hand", () => {
    const r = parse([
      "Bob played Pikachu to the Active Spot.",
      "Bob played Hilda.",
      "- Bob drew 2 cards.",
      "   • Eevee, Eevee",
      "Bob played Lillie's Determination.",
      "- Bob shuffled 7 cards into their deck.",
      "- Bob drew 6 cards.",
    ]);
    const read = readPlayer(r, r.steps.length - 1, "Bob")!;
    const eevee = card(read.cards, "Eevee")!;
    expect(eevee).toMatchObject({ seen: 2, visible: 0, inHand: 0, hiddenMin: 2, hiddenMax: 4 });
    expect(read.handUnknown).toBe(6);
    expect(read.hiddenPool).toBe(read.deckSize + read.prizesLeft + 6);
    expect(eevee.handChanceMin).toBeCloseTo(chanceAtLeastOne(2, 6, read.hiddenPool));
    expect(eevee.handChanceMax).toBeCloseTo(chanceAtLeastOne(4, 6, read.hiddenPool));
    expect(eevee.handChanceMax!).toBeGreaterThan(eevee.handChanceMin);
  });

  it("Basic Energy has no copy limit", () => {
    const r = parse([
      "Bob played Pikachu to the Active Spot.",
      "Bob attached Basic Lightning Energy to Pikachu in the Active Spot.",
    ]);
    const e = card(readPlayer(r, r.steps.length - 1, "Bob")!.cards, "Basic Lightning Energy")!;
    expect(e.hiddenMax).toBeNull();
    expect(e.handChanceMax).toBeNull();
  });

  it("never looks past the cursor", () => {
    const r = parse(["Bob played Pikachu to the Active Spot.", "Bob played Eevee to the Bench."]);
    const early = readPlayer(r, r.steps.length - 2, "Bob")!;
    expect(card(early.cards, "Eevee")).toBeUndefined();
  });

  it("real-002: the end-of-game read is internally consistent", () => {
    const r = parseText(readFileSync(join(__dirname, "../fixtures/real-002.txt"), "utf8"));
    const end = readPlayer(r, r.steps.length - 1, "asandy0")!;
    expect(card(end.cards, "Steven's Beldum")!.seen).toBeGreaterThanOrEqual(1);
    expect(card(end.cards, "Basic Metal Energy")!.seen).toBeGreaterThanOrEqual(3);
    expect(end.seenTotal).toBeLessThanOrEqual(60);
    for (const c of end.cards) {
      expect(c.hiddenMin).toBeGreaterThanOrEqual(0);
      if (c.hiddenMax !== null) expect(c.hiddenMax).toBeGreaterThanOrEqual(c.hiddenMin);
      expect(c.handChanceMin).toBeGreaterThanOrEqual(0);
      expect(c.handChanceMin).toBeLessThanOrEqual(1);
    }
  });
});

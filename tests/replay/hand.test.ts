import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { deckCount, UNKNOWN_CARD } from "@/lib/replay";
import { last, parse, parseText, side } from "./helpers";

const named = (hand: string[]) => hand.filter((c) => c !== UNKNOWN_CARD);

describe("hand tracking", () => {
  it("opening hand list names the cards; the opponent's stays unrevealed", () => {
    const r = parse([
      "   • Pikachu, Iono, Basic Lightning Energy, Nest Ball, Arven, Raichu, Boss's Orders",
    ]);
    // Header ends with Bob's opening hand, so the list is Bob's.
    expect(side(last(r), "Bob").hand).toEqual([
      "Pikachu",
      "Iono",
      "Basic Lightning Energy",
      "Nest Ball",
      "Arven",
      "Raichu",
      "Boss's Orders",
    ]);
    expect(side(last(r), "Alice").hand).toEqual(Array(7).fill(UNKNOWN_CARD));
  });

  it("named draws add the card; plays and attaches remove it; count stays in sync", () => {
    const r = parse([
      "   • Pikachu, Iono, Basic Lightning Energy, Nest Ball, Arven, Raichu, Boss's Orders",
      "Bob drew Ultra Ball.",
      "Bob played Pikachu to the Active Spot.",
      "Bob attached Basic Lightning Energy to Pikachu in the Active Spot.",
      "Bob played Iono.",
      "Bob evolved Pikachu to Raichu in the Active Spot.",
      "Night Stretcher was added to Bob's hand.",
    ]);
    const bob = side(last(r), "Bob");
    expect(bob.hand).toEqual([
      "Nest Ball",
      "Arven",
      "Boss's Orders",
      "Ultra Ball",
      "Night Stretcher",
    ]);
    expect(bob.handEstimate).toBe(bob.hand.length);
  });

  it("'discarded 2 cards' + list removes those exact cards and fills the discard pile", () => {
    const r = parse([
      "   • Pikachu, Iono, Basic Lightning Energy, Nest Ball, Arven, Ultra Ball, Boss's Orders",
      "Bob played Ultra Ball.",
      "- Bob discarded 2 cards.",
      "   • Arven, Iono",
    ]);
    const bob = side(last(r), "Bob");
    expect(bob.discard).toEqual(["Ultra Ball", "Arven", "Iono"]);
    expect(bob.hand).toEqual(["Pikachu", "Basic Lightning Energy", "Nest Ball", "Boss's Orders"]);
  });

  it("shuffling listed cards that weren't in hand (from the Bench) doesn't empty the hand", () => {
    const r = parse([
      "   • Pikachu, Iono, Basic Lightning Energy, Nest Ball, Arven, Raichu, Boss's Orders",
      "- Bob shuffled 2 cards into their deck.",
      "   • Dudunsparce, Dunsparce",
    ]);
    expect(side(last(r), "Bob").hand).toHaveLength(7);
  });
});

describe("real-001: brenfreeze (the log owner) has a fully named hand", () => {
  const r = parseText(readFileSync(join(__dirname, "../fixtures/real-001.txt"), "utf8"));
  it("every snapshot's hand is fully named for the owner and counts stay non-negative", () => {
    for (const s of r.steps) {
      const b = s.state.players["brenfreeze"]!;
      expect(b.handEstimate).toBe(b.hand.length);
      expect(deckCount(s.state, "brenfreeze")).toBeGreaterThanOrEqual(0);
    }
    const fin = side(last(r), "brenfreeze");
    expect(named(fin.hand)).toEqual(fin.hand);
    expect(fin.hand).toEqual(expect.arrayContaining(["Boss's Orders", "Budew", "Secret Box"]));
  });

  it("the opponent's hand count is tracked but unnamed except revealed lists", () => {
    const p = side(last(r), "PedroMZFC");
    expect(p.handEstimate).toBe(p.hand.length);
  });
});

describe("deckCount", () => {
  const r = parseText(readFileSync(join(__dirname, "../fixtures/sample-battle.txt"), "utf8"));
  it("60 minus hand, in play, discard, Lost Zone, Prizes and own Stadium", () => {
    const t1 = r.steps[r.turnStarts[1]!]!.state; // TidePool88's turn 1 starts, before the draw
    // TidePool88: 6 in hand + Miraidon ex in play + 6 Prizes → 47.
    expect(deckCount(t1, "TidePool88")).toBe(60 - 6 - 1 - 6);
    for (const s of r.steps)
      for (const p of r.players) expect(deckCount(s.state, p)).toBeGreaterThanOrEqual(0);
  });
});

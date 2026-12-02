import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { active, last, parse, parseText, side } from "./helpers";

const board = [
  "Alice played Landorus to the Active Spot.",
  "Alice played Pikachu to the Bench.",
  "Alice attached Basic Fighting Energy to Landorus in the Active Spot.",
  "Alice attached Basic Lightning Energy to Landorus in the Active Spot.",
  "Alice attached Basic Psychic Energy to Landorus in the Active Spot.",
];

describe('"N cards were discarded from X." (retreat cost and similar)', () => {
  it("discards the listed attachments", () => {
    const r = parse([
      ...board,
      "Alice retreated Landorus to the Bench.",
      "- 2 cards were discarded from Alice's Landorus.",
      "   • Basic Fighting Energy, Basic Lightning Energy",
    ]);
    const s = last(r);
    expect(active(s, "Alice").energy).toEqual(["Basic Psychic Energy"]);
    expect(side(s, "Alice").discard).toEqual(["Basic Fighting Energy", "Basic Lightning Energy"]);
  });

  it("without a list, takes the newest attachments and never invents a card named 'cards'", () => {
    const r = parse([...board, "- 2 cards were discarded from Alice's Landorus."]);
    const s = last(r);
    expect(active(s, "Alice").energy).toEqual(["Basic Fighting Energy"]);
    expect(side(s, "Alice").discard).toEqual(["Basic Psychic Energy", "Basic Lightning Energy"]);
  });
});

describe("real-002: Landorus pays its retreat cost", () => {
  const r = parseText(readFileSync(join(__dirname, "../fixtures/real-002.txt"), "utf8"));
  it("both Energy leave Landorus for the discard pile", () => {
    const i = r.steps.findIndex(
      (s) => s.text === "2 cards were discarded from brenfreeze's Landorus.",
    );
    const p = r.steps[i]!.state.players["brenfreeze"]!;
    const before = r.steps[i - 1]!.state.players["brenfreeze"]!;
    expect(p.active?.name).toBe("Landorus");
    expect(p.active?.energy).toEqual([]);
    expect(p.discard.length).toBe(before.discard.length + 2);
    expect(p.discard.slice(-2)).toEqual(["Basic Fighting Energy", "Basic Lightning Energy"]);
  });
  it("no discard pile ever holds a placeholder named 'cards'", () => {
    for (const s of r.steps)
      for (const p of Object.values(s.state.players)) expect(p.discard).not.toContain("cards");
  });
});

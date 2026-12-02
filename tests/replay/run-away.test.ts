import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { deckCount } from "@/lib/replay";
import { benchNames, last, parse, parseText, side } from "./helpers";

// Dudunsparce's Run Away Draw: draw 3, then shuffle this Pokémon and everything on it into the deck.
const board = [
  "Alice played Pikachu to the Active Spot.",
  "Alice played Dunsparce to the Bench.",
  "Alice played Eevee to the Bench.",
  "Alice evolved Dunsparce to Dudunsparce on the Bench.",
];

describe("an Ability that shuffles its own Pokémon into the deck", () => {
  it("removes the Pokémon (whole stack) from play when the shuffled list is exactly its stack", () => {
    const r = parse([
      ...board,
      "Alice played Dudunsparce.",
      "- Alice drew 3 cards.",
      "   • Iono, Arven, Nest Ball",
      "- Alice shuffled 2 cards into their deck.",
      "   • Dudunsparce, Dunsparce",
    ]);
    const s = last(r);
    expect(benchNames(s, "Alice")).toEqual(["Eevee"]);
    // Nothing went to the discard pile, and the hand keeps the 3 cards it drew.
    expect(side(s, "Alice").discard).toEqual([]);
    expect(side(s, "Alice").hand.slice(-3)).toEqual(["Iono", "Arven", "Nest Ball"]);
  });

  it("takes attached cards with it", () => {
    const r = parse([
      ...board,
      "Alice attached Basic Psychic Energy to Dudunsparce on the Bench.",
      "Alice played Dudunsparce.",
      "- Alice drew 3 cards.",
      "- Alice shuffled 3 cards into their deck.",
      "   • Dudunsparce, Dunsparce, Basic Psychic Energy",
    ]);
    expect(benchNames(last(r), "Alice")).toEqual(["Eevee"]);
  });

  it("a list that isn't exactly the stack is a normal hand → deck shuffle", () => {
    const r = parse([
      ...board,
      "Alice played Dudunsparce.",
      "- Alice drew 3 cards.",
      "- Alice shuffled 1 card into their deck.",
      "   • Dudunsparce",
    ]);
    expect(benchNames(last(r), "Alice")).toEqual(["Dudunsparce", "Eevee"]);
  });

  it("outside an Ability (e.g. Super Rod from the discard pile) nothing leaves play", () => {
    const r = parse([
      ...board,
      "Alice played Super Rod.",
      "- Alice shuffled 2 cards into their deck.",
      "   • Dudunsparce, Dunsparce",
    ]);
    expect(benchNames(last(r), "Alice")).toEqual(["Dudunsparce", "Eevee"]);
  });
});

describe("real-001: brenfreeze's Dudunsparce runs away", () => {
  const r = parseText(readFileSync(join(__dirname, "../fixtures/real-001.txt"), "utf8"));
  it("leaves the Bench, the hand is untouched by the shuffle, and the deck grows by 2", () => {
    const i = r.steps.findIndex((s) => s.text === "brenfreeze shuffled 2 cards into their deck.");
    const before = r.steps[i - 1]!.state;
    const after = r.steps[i]!.state;
    expect(benchNames(r.steps[i - 1]!, "brenfreeze")).toContain("Dudunsparce");
    expect(benchNames(r.steps[i]!, "brenfreeze")).not.toContain("Dudunsparce");
    // (The Prize-card Dudunsparce was used earlier this turn to evolve Dunsparce.)
    expect(after.players["brenfreeze"]!.hand).toEqual(before.players["brenfreeze"]!.hand);
    expect(deckCount(after, "brenfreeze")).toBe(deckCount(before, "brenfreeze") + 2);
  });
});

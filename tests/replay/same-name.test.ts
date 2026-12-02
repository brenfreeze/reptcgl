import { describe, expect, it } from "vitest";
import { bench, last, parse, side } from "./helpers";

// Two Pokémon with the same name in play (Kellbry's two Mega Rayquaza ex).
const board = [
  "Alice played Mega Rayquaza ex to the Active Spot.",
  "Alice played Mega Rayquaza ex to the Bench.",
  "Bob played Thundurus to the Active Spot.",
  "Bob's Thundurus used Thunderous Edge on Alice's Mega Rayquaza ex for 180 damage.",
];
const hitAgain = "Bob's Thundurus used Thunderous Edge on Alice's Mega Rayquaza ex for 180 damage.";
const damages = (r: ReturnType<typeof parse>) => {
  const a = side(last(r), "Alice");
  return [a.active?.damage, ...a.bench.map((m) => m.damage)];
};

describe("switching between two same-named Pokémon", () => {
  it("retreating into the other copy swaps them, so the next attack hits the fresh one", () => {
    const r = parse([
      ...board,
      "Alice retreated Mega Rayquaza ex to the Bench.",
      "Alice's Mega Rayquaza ex is now in the Active Spot.",
      hitAgain,
    ]);
    expect(damages(r)).toEqual([180, 180]);
  });

  it("Boss's Orders ('was switched with' + 'is now in the Active Spot') swaps exactly once", () => {
    const r = parse([
      ...board,
      "Bob played Boss's Orders.",
      "- Alice's Mega Rayquaza ex was switched with Alice's Mega Rayquaza ex to become the Active Pokémon.",
      "Alice's Mega Rayquaza ex is now in the Active Spot.",
      hitAgain,
    ]);
    expect(damages(r)).toEqual([180, 180]);
    // The restating line folds into the switch step instead of switching back.
    const sw = r.steps.find((s) => s.text.includes("was switched with"))!;
    expect(sw.details).toEqual(["Alice's Mega Rayquaza ex is now in the Active Spot."]);
  });

  it("a Switch-type effect with only 'is now in the Active Spot' swaps too", () => {
    const r = parse([
      ...board,
      "Alice played Switch.",
      "- Alice's Mega Rayquaza ex is now in the Active Spot.",
      hitAgain,
    ]);
    expect(damages(r)).toEqual([180, 180]);
  });

  it("uids follow the Pokémon: the damaged one is now on the Bench", () => {
    const r = parse([
      ...board,
      "Alice retreated Mega Rayquaza ex to the Bench.",
      "Alice's Mega Rayquaza ex is now in the Active Spot.",
    ]);
    const a = side(last(r), "Alice");
    expect(a.active?.damage).toBe(0);
    expect(bench(last(r), "Alice", 0).damage).toBe(180);
  });

  it("no same-named Pokémon on the Bench: 'is now in the Active Spot' for the Active is a no-op", () => {
    const r = parse([
      "Alice played Pikachu to the Active Spot.",
      "Alice played Eevee to the Bench.",
      "Alice's Pikachu is now in the Active Spot.",
    ]);
    expect(side(last(r), "Alice").active?.name).toBe("Pikachu");
    expect(side(last(r), "Alice").bench.map((m) => m.name)).toEqual(["Eevee"]);
  });
});

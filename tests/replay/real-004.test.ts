import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { last, parse, parseText, side } from "./helpers";

// Kellbry runs two Mega Rayquaza ex at once, and the log names them the same way. Which one a
// line means has to come from the cards it holds and the damage it has.
const r = parseText(readFileSync(join(__dirname, "../fixtures/real-004.txt"), "utf8"));
const at = (prefix: string, from = 0) => {
  const i = r.steps.findIndex((s, k) => k >= from && s.text.startsWith(prefix));
  if (i < 0) throw new Error(`no step: ${prefix}`);
  return i;
};
const kellbry = (i: number) => r.steps[i]!.state.players["Kellbry"]!;
const rayquazas = (i: number) => {
  const p = kellbry(i);
  return [p.active, ...p.bench].filter((m) => m?.name === "Mega Rayquaza ex");
};

describe("real-004 (Kellbry vs brenfreeze): two Mega Rayquaza ex", () => {
  it("has no unrecognized lines", () => {
    expect(r.diagnostics.unknownLines).toEqual([]);
  });

  it("Inferno X takes the two Fire Energy off the Rayquaza that has them", () => {
    const i = at("2 cards were discarded from Kellbry's Mega Rayquaza ex.");
    const [a, b] = rayquazas(i - 1).sort((x, y) => y!.damage - x!.damage);
    expect(a!.energy).toEqual(["Basic Fire Energy", "Basic Fire Energy", "Basic Lightning Energy"]);
    const after = rayquazas(i).sort((x, y) => y!.damage - x!.damage);
    expect(after[0]!.energy).toEqual(["Basic Lightning Energy"]);
    expect(after[1]!.energy).toEqual(b!.energy);
  });

  it("Boss's Orders brings up the damaged Rayquaza, the one 240 damage Knocks Out", () => {
    const sw = at("Kellbry's Mega Rayquaza ex was switched with");
    const benched = rayquazas(sw - 1);
    expect(benched.map((m) => m!.damage).sort((x, y) => x - y)).toEqual([0, 180]);
    const active = kellbry(sw).active!;
    expect(active.name).toBe("Mega Rayquaza ex");
    expect(active.damage).toBe(180);
    // The Knock Out discards exactly what it held: one Basic Lightning Energy.
    expect(active.energy).toEqual(["Basic Lightning Energy"]);
    const ko = at("Kellbry's Mega Rayquaza ex was Knocked Out!", sw);
    const left = rayquazas(ko);
    expect(left).toHaveLength(1);
    expect(left[0]!.damage).toBe(0);
    expect(left[0]!.uid).not.toBe(active.uid);
  });
});

describe("same-named Pokémon (synthetic)", () => {
  const setup = [
    "Bob played Pikachu to the Active Spot.",
    "Alice played Eevee to the Active Spot.",
    "Alice played Eevee to the Bench.",
    "Alice played Eevee to the Bench.",
    "Alice played Snorlax to the Bench.",
  ];

  it("a switch to a shared name, then a Knock Out that turn: the more damaged copy", () => {
    const r2 = parse([
      ...setup,
      "Bob's Turn",
      "Bob's Pikachu used Thunder Shock on Alice's Eevee for 60 damage.",
      "Alice's Turn",
      // The damaged Eevee retreats into Snorlax's slot: last on the Bench, behind two clean ones.
      "Alice retreated Eevee to the Bench.",
      "Alice's Snorlax is now in the Active Spot.",
      "Bob's Turn",
      "Bob played Boss's Orders.",
      "- Alice's Eevee was switched with Alice's Snorlax to become the Active Pokémon.",
      "Alice's Eevee is now in the Active Spot.",
      "Bob's Pikachu used Thunder Shock on Alice's Eevee for 60 damage.",
      "Alice's Eevee was Knocked Out!",
    ]);
    expect(r2.diagnostics.unknownLines).toEqual([]);
    const i = r2.steps.findIndex((s) => s.text.includes("was switched with"));
    expect(r2.steps[i]!.state.players["Alice"]!.active!.damage).toBe(60);
  });

  it("without a Knock Out that turn, the first copy by name (unchanged)", () => {
    const r2 = parse([
      ...setup,
      "Bob played Boss's Orders.",
      "- Alice's Snorlax was switched with Alice's Eevee to become the Active Pokémon.",
      "Alice's Snorlax is now in the Active Spot.",
    ]);
    expect(side(last(r2), "Alice").active!.name).toBe("Snorlax");
  });
});

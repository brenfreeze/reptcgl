import { describe, expect, it } from "vitest";
import { UNKNOWN_CARD } from "@/lib/replay";
import { last, parse, side } from "./helpers";

const count = (body: string[]) => parse(body).steps.length;

describe("detail folding", () => {
  const attack = [
    "Alice played Charizard ex to the Active Spot.",
    "Bob played Rattata to the Active Spot.",
    "Alice's Charizard ex used Burning Darkness on Bob's Rattata for 270 damage.",
  ];
  const breakdown = [
    "- Damage breakdown:",
    "   • Base damage: 240 damage",
    "   • Defiance Band: +30 damage",
  ];

  it("damage breakdown folds into the attack step's details and creates no steps", () => {
    const r = parse([...attack, ...breakdown]);
    expect(r.steps.length).toBe(count(attack));
    const s = last(r);
    expect(s.action).toMatchObject({ type: "attack", damage: 270 });
    expect(s.details).toEqual(
      expect.arrayContaining([
        "Damage breakdown:",
        "Base damage: 240 damage",
        "Defiance Band: +30 damage",
      ]),
    );
    expect(s.details).toHaveLength(3);
    expect(side(s, "Bob").active?.damage).toBe(270);
  });

  it("'N drawn cards.' folds", () => {
    const body = ["Alice drew 2 cards."];
    const r = parse([...body, "- 2 drawn cards."]);
    expect(r.steps.length).toBe(count(body));
    expect(last(r).details).toContain("2 drawn cards.");
  });

  it.each(["deck", "hand"])("'X shuffled their %s.' folds", (what) => {
    const body = ["Alice played Nest Ball."];
    const r = parse([...body, `- Alice shuffled their ${what}.`]);
    expect(r.steps.length).toBe(count(body));
    expect(last(r).details).toContain(`Alice shuffled their ${what}.`);
  });

  it("a revealed list after 'drew 2 cards' folds and names those cards in hand", () => {
    const body = ["Alice drew 2 cards."];
    const without = parse(body);
    const r = parse([...body, "   • Rare Candy, Defiance Band"]);
    expect(r.steps.length).toBe(without.steps.length);
    const s = last(r);
    expect(s.action).toMatchObject({ type: "draw", count: 2 });
    expect(s.details).toContain("Rare Candy, Defiance Band");
    // Only the hand's names change: the count and everything else match the unlisted version.
    const alice = s.state.players["Alice"]!;
    const aliceWithout = last(without).state.players["Alice"]!;
    expect(alice.hand.slice(-2)).toEqual(["Rare Candy", "Defiance Band"]);
    expect(alice.handEstimate).toBe(aliceWithout.handEstimate);
    expect({ ...alice, hand: [] }).toEqual({ ...aliceWithout, hand: [] });
  });

  it("'discarded 2 cards' plus a list fills the placeholders in that step's snapshot", () => {
    const body = ["Alice played Ultra Ball.", "- Alice discarded 2 cards."];
    const before = last(parse(body));
    expect(side(before, "Alice").discard).toEqual(["Ultra Ball", UNKNOWN_CARD, UNKNOWN_CARD]);

    const r = parse([...body, "   • Super Rod, Basic Fire Energy"]);
    expect(r.steps.length).toBe(before.index + 1);
    const s = last(r);
    expect(s.action).toMatchObject({ type: "discard", count: 2, card: null });
    expect(side(s, "Alice").discard).toEqual(["Ultra Ball", "Super Rod", "Basic Fire Energy"]);
    expect(s.details).toContain("Super Rod, Basic Fire Energy");
    expect(side(s, "Alice").handEstimate).toBe(4);
  });

  it("later steps see the filled discard too", () => {
    const r = parse([
      "- Alice discarded 2 cards.",
      "   • Super Rod, Basic Fire Energy",
      "Alice ended their turn.",
    ]);
    expect(side(last(r), "Alice").discard).toEqual(["Super Rod", "Basic Fire Energy"]);
  });

  it("a list not preceded by an expecting step still folds at depth >= 2", () => {
    const body = ["Alice played Nest Ball."];
    const r = parse([...body, "   • Pidgey, Charmander"]);
    expect(r.steps.length).toBe(count(body));
    expect(last(r).details).toContain("Pidgey, Charmander");
    expect(r.diagnostics.unknownLines).toEqual([]);
  });

  it("a list at depth < 2 that nothing expects is not folded", () => {
    const body = ["Alice played Nest Ball."];
    const r = parse([...body, "Pidgey, Charmander"]);
    expect(r.steps.length).toBe(count(body) + 1);
    expect(last(r).action.type).toBe("unknown");
  });

  it("a turn header right after 'drew 2 cards' is NOT folded", () => {
    const r = parse(["Alice drew 2 cards.", "Turn # 1 - Alice's Turn"]);
    const s = last(r);
    expect(s.action).toMatchObject({ type: "turnStart", number: 1, player: "Alice" });
    expect(r.steps.at(-2)?.details).toEqual([]);
    expect(r.turnStarts).toContain(s.index);
  });

  it("Setup right after a list-expecting line is NOT folded", () => {
    const r = parse(["Alice drew 2 cards.", "Setup"]);
    expect(last(r).action).toMatchObject({ type: "turnStart", number: 0 });
  });
});

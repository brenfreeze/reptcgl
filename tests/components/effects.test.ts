import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  nextTurnEffects,
  recentAttackers,
  rewordEffect,
  type EffectLookup,
} from "@/components/replay/effects";
import { orbStyle } from "@/components/replay/EnergyIcon";
import { attachedGroups } from "@/components/replay/view";
import { isParseError, parseReplay, type Replay } from "@/lib/replay";

function load(text: string): Replay {
  const r = parseReplay(text);
  if (isParseError(r)) throw new Error(r.error);
  return r;
}

const REAL = load(readFileSync(join(__dirname, "../fixtures/real-001.txt"), "utf8"));
const ITCHY = "During your opponent's next turn, they can't play any Item cards from their hand.";
const lookup =
  (table: Record<string, string>): EffectLookup =>
  (pokemon, attack) =>
    table[`${pokemon}/${attack}`];

const attackStep = (r: Replay, attack: string, nth = 0) =>
  r.steps.filter((s) => s.action.type === "attack" && s.action.attack === attack)[nth]!.index;
const nextTurnStart = (r: Replay, after: number, n = 1) =>
  r.turnStarts.filter((t) => t > after)[n - 1]!;

describe("next-turn effects (real-001: Budew's Itchy Pollen)", () => {
  const effectOf = lookup({ "Budew/Itchy Pollen": ITCHY });
  const i = attackStep(REAL, "Itchy Pollen");

  it("shows on the opponent's side from the attack through the end of their next turn", () => {
    const at = nextTurnEffects(REAL, i, effectOf);
    expect(at).toHaveLength(1);
    expect(at[0]).toMatchObject({
      affected: "PedroMZFC",
      by: "brenfreeze",
      attacker: "Budew",
      attack: "Itchy Pollen",
      text: "They can't play any Item cards from their hand.",
    });
    const theirs = nextTurnStart(REAL, i);
    expect(nextTurnEffects(REAL, theirs, effectOf)).toHaveLength(1);
    const mine = nextTurnStart(REAL, i, 2);
    expect(nextTurnEffects(REAL, mine - 1, effectOf)).toHaveLength(1);
    // The second Itchy Pollen starts its own; the first one is over by then.
    const second = attackStep(REAL, "Itchy Pollen", 1);
    for (let k = mine; k < second; k++) expect(nextTurnEffects(REAL, k, effectOf)).toEqual([]);
  });

  it("isn't shown before the attack, or without the card's text", () => {
    expect(nextTurnEffects(REAL, i - 1, effectOf)).toEqual([]);
    expect(nextTurnEffects(REAL, i, () => null)).toEqual([]);
    expect(nextTurnEffects(REAL, i, () => "Discard an Energy from this Pokémon.")).toEqual([]);
  });

  it("asks only about recent attackers", () => {
    expect(recentAttackers(REAL, i)).toContain("Budew");
    expect(recentAttackers(REAL, 0)).toEqual([]);
  });
});

// A synthetic game: A attacks with Pokémon whose effects are about themselves, the Defending
// Pokémon, or a coin flip.
const SYN = load(`Setup
Alice chose heads for the opening coin flip.
Alice won the coin toss.
Alice decided to go first.
Alice drew 7 cards for the opening hand.
- 7 drawn cards.
Bob drew 7 cards for the opening hand.
- 7 drawn cards.
Alice played Wall to the Active Spot.
Bob played Foe to the Active Spot.
Bob played Spare to the Bench.

Alice's Turn
Alice drew a card.
Alice's Wall used Shell Up on Bob's Foe for 10 damage.

Bob's Turn
Bob drew a card.
Bob's Foe used Bite on Alice's Wall for 10 damage.

Alice's Turn
Alice drew a card.
Alice's Wall used Glare on Bob's Foe for 10 damage.

Bob's Turn
Bob drew a card.
Bob retreated Foe to the Bench.
Bob's Spare is now in the Active Spot.

Alice's Turn
Alice drew a card.
Alice's Wall used Coin Guard on Bob's Spare for 10 damage.
- Alice flipped a coin and it landed on tails.
Alice's Wall used Big Swing on Bob's Spare for 10 damage.

Bob's Turn
Bob drew a card.
`);

describe("next-turn effects: who they're about", () => {
  const effectOf = lookup({
    "Wall/Shell Up":
      "During your opponent's next turn, prevent all damage done to this Pokémon by attacks.",
    "Wall/Glare": "During your opponent's next turn, the Defending Pokémon can't attack.",
    "Wall/Coin Guard":
      "Flip a coin. If heads, during your opponent's next turn, prevent all damage done to this Pokémon by attacks.",
    "Wall/Big Swing": "During your next turn, this Pokémon can't use Big Swing.",
  });

  it("protection for the attacker shows on the attacker's side, with its name", () => {
    const e = nextTurnEffects(SYN, attackStep(SYN, "Shell Up"), effectOf);
    expect(e).toHaveLength(1);
    expect(e[0]).toMatchObject({
      affected: "Alice",
      text: "Prevent all damage done to Wall by attacks.",
    });
  });

  it("the Defending Pokémon's effect is on the opponent's side and ends when it leaves the Active Spot", () => {
    const i = attackStep(SYN, "Glare");
    const e = nextTurnEffects(SYN, i, effectOf);
    expect(e[0]).toMatchObject({ affected: "Bob", text: "Foe can't attack." });
    const retreat = SYN.steps.find((s) => s.index > i && s.action.type === "switch")!.index;
    expect(nextTurnEffects(SYN, retreat - 1, effectOf)).toHaveLength(1);
    expect(nextTurnEffects(SYN, retreat, effectOf)).toEqual([]);
  });

  it("a coin-flip effect applies only on the matching flip", () => {
    const i = attackStep(SYN, "Coin Guard");
    expect(nextTurnEffects(SYN, i, effectOf).map((e) => e.attack)).not.toContain("Coin Guard");
  });

  it("'during your next turn' is on the attacker's side through their next turn", () => {
    const i = attackStep(SYN, "Big Swing");
    const e = nextTurnEffects(SYN, i, effectOf).filter((x) => x.attack === "Big Swing");
    expect(e[0]).toMatchObject({ affected: "Alice", text: "Wall can't use Big Swing." });
    const last = SYN.steps.length - 1;
    expect(nextTurnEffects(SYN, last, effectOf).map((x) => x.attack)).toContain("Big Swing");
  });

  it("rewords the printed sentence", () => {
    expect(rewordEffect("This Pokémon can't attack during your next turn.", "Wall", null)).toBe(
      "Wall can't attack.",
    );
    expect(
      rewordEffect(
        "If heads, during your opponent's next turn, the Defending Pokémon can't retreat.",
        "Wall",
        "Foe",
      ),
    ).toBe("Foe can't retreat.");
  });
});

describe("attachedGroups", () => {
  it("lists pre-evolutions, Tools and Energy with copies counted", () => {
    const groups = attachedGroups({
      uid: 1,
      name: "Charizard ex",
      evolvedFrom: ["Charmander", "Charmeleon"],
      energy: ["Basic Fire Energy", "Basic Fire Energy", "Jet Energy"],
      tools: ["Brave Bangle"],
      damage: 0,
      conditions: [],
    });
    expect(groups).toEqual([
      {
        label: "Evolved from",
        cards: [
          { name: "Charmander", count: 1 },
          { name: "Charmeleon", count: 1 },
        ],
      },
      { label: "Tool", cards: [{ name: "Brave Bangle", count: 1 }] },
      {
        label: "Energy",
        cards: [
          { name: "Basic Fire Energy", count: 2 },
          { name: "Jet Energy", count: 1 },
        ],
      },
    ]);
  });

  it("is empty for a bare Pokémon", () => {
    expect(
      attachedGroups({
        uid: 1,
        name: "Pichu",
        evolvedFrom: [],
        energy: [],
        tools: [],
        damage: 0,
        conditions: [],
      }),
    ).toEqual([]);
  });
});

describe("Energy orb sprite", () => {
  // Where the icon's centre lands on the full-size sheet, given the % size and position.
  function centreOnSheet(type: string, icon = 17) {
    const st = orbStyle(type)!;
    const [sw, sh] = String(st.backgroundSize)
      .split(" ")
      .map((v) => (parseFloat(v) / 100) * icon);
    const [px, py] = String(st.backgroundPosition)
      .split(" ")
      .map((v) => parseFloat(v) / 100);
    const offX = px! * (icon - sw!);
    const offY = py! * (icon - sh!);
    return [((icon / 2 - offX) / sw!) * 1280, ((icon / 2 - offY) / sh!) * 1698];
  }

  it("puts each type's orb centre in the middle of the icon, at any size", () => {
    for (const [type, at] of [
      ["fire", [640, 210]],
      ["fairy", [857, 1468]],
      ["metal", [1086, 634.5]],
    ] as const) {
      for (const size of [10, 17, 60]) {
        const [x, y] = centreOnSheet(type, size);
        expect(x).toBeCloseTo(at[0], 0);
        expect(y).toBeCloseTo(at[1], 0);
      }
    }
  });

  it("has no orb for unknown types", () => {
    expect(orbStyle("plasma")).toBeUndefined();
  });
});

describe("bestCardLine", () => {
  it("says what the card did", async () => {
    const { bestCardLine } = await import("@/components/replay/view");
    const base = {
      player: "A",
      pokemon: "X",
      knockOuts: 0,
      prizes: 0,
      damage: 0,
      attacks: 0,
      abilities: 0,
      topAttack: null,
    };
    expect(bestCardLine({ ...base, basis: "attacks", prizes: 1, knockOuts: 1, damage: 90 })).toBe(
      "1 Prize card · 1 KO · 90 damage",
    );
    expect(bestCardLine({ ...base, basis: "attacks", damage: 30 })).toBe("30 damage");
    expect(bestCardLine({ ...base, basis: "abilities", abilities: 3 })).toBe("Used its Ability 3×");
    expect(bestCardLine({ ...base, basis: "active" })).toBe("In the Active Spot at the end");
  });
});

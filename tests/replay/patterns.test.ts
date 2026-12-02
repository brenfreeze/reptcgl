import { describe, expect, it } from "vitest";
import { UNKNOWN_CARD } from "@/lib/replay";
import {
  A,
  B,
  FIRST_BODY_LINE,
  active,
  bench,
  benchNames,
  last,
  must,
  parse,
  parseText,
  side,
} from "./helpers";

describe("pattern 1-2: turn headers and Setup", () => {
  it("row 1: Turn header sets the turn and is recorded in turnStarts", () => {
    const r = parse("Turn # 3 - Bob's Turn");
    const s = last(r);
    expect(s.action).toMatchObject({ type: "turnStart", number: 3, player: B });
    expect(s.state.turn).toEqual({ number: 3, player: B });
    expect(r.turnStarts).toContain(s.index);
  });

  it("row 2: Setup is turn 0 with no player", () => {
    const r = parse();
    const s = must(r.steps[0]);
    expect(s.action).toMatchObject({ type: "turnStart", number: 0, player: null });
    expect(s.state.turn).toEqual({ number: 0, player: null });
    expect(r.turnStarts).toContain(0);
  });
});

describe("pattern 3-4: opening hand and mulligan", () => {
  it("row 3: opening hand sets the hand estimate", () => {
    const r = parse();
    const s = must(r.steps.find((x) => x.action.type === "openingHand" && x.text.startsWith(B)));
    expect(s.action).toMatchObject({ type: "openingHand", player: B, count: 7 });
    expect(side(s, B).handEstimate).toBe(7);
  });

  it("row 4: mulligan extra cards add to hand", () => {
    const s = last(parse("Bob drew 2 more cards because of a mulligan."));
    expect(s.action).toMatchObject({ type: "draw", player: B, count: 2 });
    expect(side(s, B).handEstimate).toBe(9);
  });

  it("row 4: singular form", () => {
    const s = last(parse("Bob drew 1 more card because of a mulligan."));
    expect(s.action).toMatchObject({ type: "draw", player: B, count: 1 });
    expect(side(s, B).handEstimate).toBe(8);
  });
});

describe("pattern 5-8: draws (ordering)", () => {
  it("row 5: drew X and played it to the Bench beats a named draw", () => {
    const s = last(parse("Alice drew Pidgey and played it to the Bench."));
    expect(s.action).toMatchObject({
      type: "searchToBoard",
      player: A,
      card: "Pidgey",
      zone: "bench",
    });
    expect(benchNames(s, A)).toEqual(["Pidgey"]);
    expect(s.focus).toEqual([{ owner: A, zone: "bench", index: 0, tone: "actor" }]);
    expect(side(s, A).handEstimate).toBe(7);
  });

  it("row 5: Active Spot variant", () => {
    const s = last(parse("Alice drew Pidgey and played it to the Active Spot."));
    expect(s.action).toMatchObject({ type: "searchToBoard", card: "Pidgey", zone: "active" });
    expect(active(s, A).name).toBe("Pidgey");
  });

  it("row 6: drew N cards expects a list", () => {
    const s = last(parse("Alice drew 2 cards."));
    expect(s.action).toMatchObject({
      type: "draw",
      player: A,
      count: 2,
      card: null,
      listed: true,
    });
    expect(side(s, A).handEstimate).toBe(9);
  });

  it("row 7: drew a card", () => {
    const s = last(parse("Alice drew a card."));
    expect(s.action).toMatchObject({ type: "draw", player: A, count: 1, card: null });
    expect(side(s, A).handEstimate).toBe(8);
  });

  it("row 8: drew <Card> is a named draw", () => {
    const s = last(parse("Alice drew Boss's Orders."));
    expect(s.action).toMatchObject({ type: "draw", player: A, count: 1, card: "Boss's Orders" });
    expect(side(s, A).handEstimate).toBe(8);
  });

  it("distinguishes 'drew 2 cards', 'drew a card' and a named card", () => {
    const r = parse(["Alice drew 2 cards.", "Alice drew a card.", "Alice drew Boss's Orders."]);
    const [n, a, named] = r.steps.slice(-3).map((x) => x.action);
    expect(n).toMatchObject({ count: 2, card: null });
    expect(a).toMatchObject({ count: 1, card: null });
    expect(named).toMatchObject({ count: 1, card: "Boss's Orders" });
  });
});

describe("pattern 9: stadium", () => {
  it("plays a stadium from hand", () => {
    const s = last(parse("Alice played Levincia to the Stadium spot."));
    expect(s.action).toMatchObject({
      type: "stadium",
      player: A,
      card: "Levincia",
      fromHand: true,
    });
    expect(s.state.stadium).toEqual({ name: "Levincia", owner: A });
    expect(side(s, A).handEstimate).toBe(6);
  });

  it("replacing a stadium sends the old one to its owner's discard", () => {
    const s = last(
      parse([
        "Alice played Levincia to the Stadium spot.",
        "Bob played Path to the Peak to the Stadium spot.",
      ]),
    );
    expect(s.state.stadium).toEqual({ name: "Path to the Peak", owner: B });
    expect(side(s, A).discard).toEqual(["Levincia"]);
    expect(side(s, B).discard).toEqual([]);
  });
});

describe("pattern 10: play Pokémon", () => {
  it("plays to the Active Spot from hand", () => {
    const s = last(parse("Alice played Pikachu to the Active Spot."));
    expect(s.action).toMatchObject({
      type: "playPokemon",
      player: A,
      card: "Pikachu",
      zone: "active",
      fromHand: true,
    });
    expect(active(s, A).name).toBe("Pikachu");
    expect(side(s, A).handEstimate).toBe(6);
  });

  it("plays to the Bench", () => {
    const s = last(
      parse(["Alice played Pikachu to the Bench.", "Alice played Eevee to the Bench."]),
    );
    expect(benchNames(s, A)).toEqual(["Pikachu", "Eevee"]);
    expect(side(s, A).handEstimate).toBe(5);
  });

  it("a nested (depth > 0) play is not from hand", () => {
    const s = last(parse("- Alice played Pikachu to the Bench."));
    expect(s.action).toMatchObject({ type: "playPokemon", zone: "bench", fromHand: false });
    expect(side(s, A).handEstimate).toBe(7);
  });

  it("new Pokémon get distinct uids", () => {
    const s = last(
      parse(["Alice played Pikachu to the Bench.", "Alice played Pikachu to the Bench."]),
    );
    expect(bench(s, A, 0).uid).not.toBe(bench(s, A, 1).uid);
  });
});

describe("pattern 11: play trainer", () => {
  it("goes to discard and costs a card from hand", () => {
    const s = last(parse("Alice played Nest Ball."));
    expect(s.action).toMatchObject({
      type: "playTrainer",
      player: A,
      card: "Nest Ball",
      fromHand: true,
    });
    expect(side(s, A).discard).toEqual(["Nest Ball"]);
    expect(side(s, A).handEstimate).toBe(6);
  });

  it("nested trainer play does not change hand", () => {
    const s = last(parse("- Alice played Nest Ball."));
    expect(s.action).toMatchObject({ type: "playTrainer", fromHand: false });
    expect(side(s, A).handEstimate).toBe(7);
  });
});

describe("pattern 12: attach", () => {
  const board = ["Alice played Pikachu to the Active Spot."];

  it("Energy goes to energy", () => {
    const s = last(
      parse([...board, "Alice attached Basic Fire Energy to Pikachu in the Active Spot."]),
    );
    expect(s.action).toMatchObject({
      type: "attach",
      player: A,
      owner: A,
      card: "Basic Fire Energy",
      target: "Pikachu",
      zone: "active",
      fromHand: true,
    });
    expect(active(s, A).energy).toEqual(["Basic Fire Energy"]);
    expect(active(s, A).tools).toEqual([]);
    expect(side(s, A).handEstimate).toBe(5);
    expect(s.focus).toMatchObject([{ owner: A, zone: "active", index: 0 }]);
  });

  it("non-Energy goes to tools", () => {
    const s = last(
      parse([...board, "Alice attached Defiance Band to Pikachu in the Active Spot."]),
    );
    expect(active(s, A).tools).toEqual(["Defiance Band"]);
    expect(active(s, A).energy).toEqual([]);
  });

  it("attaches to a benched Pokémon", () => {
    const s = last(
      parse([
        "Alice played Eevee to the Bench.",
        "Alice attached Basic Water Energy to Eevee on the Bench.",
      ]),
    );
    expect(s.action).toMatchObject({ zone: "bench", target: "Eevee" });
    expect(bench(s, A, 0).energy).toEqual(["Basic Water Energy"]);
  });

  it("can attach to the opponent's Pokémon", () => {
    const s = last(
      parse([
        "Bob played Rattata to the Bench.",
        "Alice attached Defiance Band to Bob's Rattata on the Bench.",
      ]),
    );
    expect(s.action).toMatchObject({
      type: "attach",
      player: A,
      owner: B,
      card: "Defiance Band",
      target: "Rattata",
      zone: "bench",
    });
    expect(bench(s, B, 0).tools).toEqual(["Defiance Band"]);
    expect(side(s, A).bench).toEqual([]);
  });

  it("nested attach is not from hand", () => {
    const s = last(
      parse([...board, "- Alice attached Basic Fire Energy to Pikachu in the Active Spot."]),
    );
    expect(s.action).toMatchObject({ type: "attach", fromHand: false });
    expect(side(s, A).handEstimate).toBe(6);
  });

  it("creates the target when it is not on the board", () => {
    const s = last(parse("Alice attached Basic Fire Energy to Ghost in the Active Spot."));
    expect(active(s, A).name).toBe("Ghost");
    expect(active(s, A).energy).toEqual(["Basic Fire Energy"]);
  });
});

describe("pattern 13: evolve", () => {
  it("pushes the old name to evolvedFrom, renames, clears conditions, keeps uid", () => {
    const r = parse([
      "Alice played Charmander to the Active Spot.",
      "Alice's Charmander is now Poisoned.",
    ]);
    const before = active(last(r), A);
    expect(before.conditions).toEqual(["Poisoned"]);
    const s = last(
      parse([
        "Alice played Charmander to the Active Spot.",
        "Alice's Charmander is now Poisoned.",
        "Alice evolved Charmander to Charmeleon in the Active Spot.",
      ]),
    );
    expect(s.action).toMatchObject({
      type: "evolve",
      player: A,
      from: "Charmander",
      to: "Charmeleon",
      zone: "active",
    });
    const mon = active(s, A);
    expect(mon.name).toBe("Charmeleon");
    expect(mon.evolvedFrom).toEqual(["Charmander"]);
    expect(mon.conditions).toEqual([]);
    expect(mon.uid).toBe(before.uid);
    expect(side(s, A).handEstimate).toBe(5);
  });

  it("zone hint picks the Bench one of two same-named Pokémon", () => {
    const s = last(
      parse([
        "Alice played Charmander to the Active Spot.",
        "Alice played Charmander to the Bench.",
        "Alice evolved Charmander to Charmeleon on the Bench.",
      ]),
    );
    expect(active(s, A).name).toBe("Charmander");
    expect(bench(s, A, 0).name).toBe("Charmeleon");
  });

  it("zone hint picks the Active one when the Bench has the same name", () => {
    const s = last(
      parse([
        "Alice played Charmander to the Bench.",
        "Alice played Charmander to the Active Spot.",
        "Alice evolved Charmander to Charmeleon in the Active Spot.",
      ]),
    );
    expect(active(s, A).name).toBe("Charmeleon");
    expect(bench(s, A, 0).name).toBe("Charmander");
  });

  it("evolving twice stacks evolvedFrom bottom to top", () => {
    const s = last(
      parse([
        "Alice played Charmander to the Active Spot.",
        "Alice evolved Charmander to Charmeleon in the Active Spot.",
        "Alice evolved Charmeleon to Charizard ex in the Active Spot.",
      ]),
    );
    expect(active(s, A).evolvedFrom).toEqual(["Charmander", "Charmeleon"]);
  });

  it("a nested evolve (Rare Candy) still costs a card from hand", () => {
    const s = last(
      parse([
        "Alice played Charmander to the Active Spot.",
        "- Alice evolved Charmander to Charizard ex in the Active Spot.",
      ]),
    );
    expect(side(s, A).handEstimate).toBe(5);
  });
});

describe("pattern 14: retreat", () => {
  const board = [
    "Alice played Pikachu to the Active Spot.",
    "Alice played Eevee to the Bench.",
    "Alice played Dreepy to the Bench.",
    "Alice attached Basic Lightning Energy to Pikachu in the Active Spot.",
    "Alice's Pikachu is now Asleep.",
  ];

  it("keeps the Pokémon Active (marked retreating) while the cost is paid; clears conditions", () => {
    const r = parse([
      ...board,
      "Alice retreated Pikachu to the Bench.",
      "- Basic Lightning Energy was discarded from Alice's Pikachu.",
    ]);
    const s = last(r);
    expect(s.action).toMatchObject({ type: "detach", owner: A, from: "Pikachu" });
    const retreat = r.steps[s.index - 1]!;
    expect(retreat.action).toMatchObject({ type: "retreat", player: A, pokemon: "Pikachu" });
    expect(retreat.focus).toEqual([{ owner: A, zone: "active", index: 0, tone: "actor" }]);
    for (const st of [retreat, s]) {
      expect(side(st, A).active?.name).toBe("Pikachu");
      expect(side(st, A).retreating).toBe(true);
      expect(benchNames(st, A)).toEqual(["Eevee", "Dreepy"]);
    }
    expect(side(s, A).active?.conditions).toEqual([]);
    expect(side(s, A).active?.energy).toEqual([]);
  });

  it("swaps into the new Active's Bench slot when the new Active is named", () => {
    const s = last(
      parse([
        ...board,
        "Alice retreated Pikachu to the Bench.",
        "Alice's Dreepy is now in the Active Spot.",
      ]),
    );
    expect(side(s, A).active?.name).toBe("Dreepy");
    expect(side(s, A).retreating).toBe(false);
    expect(benchNames(s, A)).toEqual(["Eevee", "Pikachu"]);
  });

  it("a retreat with no new Active named by the next turn just stays Active", () => {
    const s = last(parse([...board, "Alice retreated Pikachu to the Bench.", "Bob's Turn"]));
    expect(side(s, A).active?.name).toBe("Pikachu");
    expect(side(s, A).retreating).toBe(false);
  });
});

describe("pattern 15: attack", () => {
  const board = [
    "Alice played Pikachu to the Active Spot.",
    "Bob played Rattata to the Active Spot.",
  ];

  it("adds damage, tracks damageDealt, focuses actor then hit", () => {
    const s = last(
      parse([...board, "Alice's Pikachu used Thunder Jolt on Bob's Rattata for 30 damage."]),
    );
    expect(s.action).toMatchObject({
      type: "attack",
      player: A,
      attacker: "Pikachu",
      attack: "Thunder Jolt",
      owner: B,
      target: "Rattata",
      damage: 30,
    });
    expect(active(s, B).damage).toBe(30);
    expect(side(s, A).damageDealt).toBe(30);
    expect(side(s, B).damageDealt).toBe(0);
    expect(s.focus).toEqual([
      { owner: A, zone: "active", index: 0, tone: "actor" },
      { owner: B, zone: "active", index: 0, tone: "hit", amount: 30 },
    ]);
  });

  it("accumulates damage over several attacks", () => {
    const line = "Alice's Pikachu used Thunder Jolt on Bob's Rattata for 30 damage.";
    const s = last(parse([...board, line, line]));
    expect(active(s, B).damage).toBe(60);
    expect(side(s, A).damageDealt).toBe(60);
  });

  it("creates a missing attacker and defender in the Active Spot", () => {
    const s = last(parse("Alice's Mew used Psychic on Bob's Zubat for 50 damage."));
    expect(active(s, A).name).toBe("Mew");
    expect(active(s, B).name).toBe("Zubat");
    expect(active(s, B).damage).toBe(50);
    expect(s.focus).toHaveLength(2);
  });

  it("hits a benched defender with the right zone in focus", () => {
    const s = last(
      parse([
        ...board,
        "Bob played Zubat to the Bench.",
        "Alice's Pikachu used Spark on Bob's Zubat for 20 damage.",
      ]),
    );
    expect(bench(s, B, 0).damage).toBe(20);
    expect(s.focus[1]).toEqual({ owner: B, zone: "bench", index: 0, tone: "hit", amount: 20 });
  });

  it("attack beats ability in ordering", () => {
    const s = last(parse([...board, "Alice's Pikachu used Spark on Bob's Rattata for 10 damage."]));
    expect(s.action.type).toBe("attack");
  });
});

describe("pattern 16: knock out", () => {
  it("discards [...evolvedFrom, name, ...energy, ...tools] and removes the Active", () => {
    const s = last(
      parse([
        "Bob played Charmander to the Active Spot.",
        "Bob attached Basic Fire Energy to Charmander in the Active Spot.",
        "Bob evolved Charmander to Charmeleon in the Active Spot.",
        "Bob attached Defiance Band to Charmeleon in the Active Spot.",
        "Bob's Charmeleon was Knocked Out!",
      ]),
    );
    expect(s.action).toMatchObject({ type: "knockOut", owner: B, pokemon: "Charmeleon" });
    expect(side(s, B).active).toBeNull();
    expect(side(s, B).discard).toEqual([
      "Charmander",
      "Charmeleon",
      "Basic Fire Energy",
      "Defiance Band",
    ]);
    expect(s.focus).toEqual([
      { owner: B, zone: "active", index: 0, tone: "ko", name: "Charmeleon" },
    ]);
  });

  it("removes a benched Pokémon and records its former index", () => {
    const s = last(
      parse([
        "Bob played Rattata to the Bench.",
        "Bob played Zubat to the Bench.",
        "Bob played Pidgey to the Bench.",
        "Bob's Zubat was Knocked Out!",
      ]),
    );
    expect(benchNames(s, B)).toEqual(["Rattata", "Pidgey"]);
    expect(s.focus).toEqual([{ owner: B, zone: "bench", index: 1, tone: "ko", name: "Zubat" }]);
    expect(side(s, B).discard).toEqual(["Zubat"]);
  });

  it("matches player names on word boundaries (Bob vs JimBob)", () => {
    const text = [
      "Setup",
      "Bob won the coin toss.",
      "Bob decided to go first.",
      "Bob drew 7 cards for the opening hand.",
      "JimBob drew 7 cards for the opening hand.",
      "Bob played Rattata to the Active Spot.",
      "JimBob played Pikachu to the Active Spot.",
      "JimBob's Pikachu was Knocked Out!",
    ].join("\n");
    const s = last(parseText(text));
    expect(s.action).toMatchObject({ type: "knockOut", owner: "JimBob", pokemon: "Pikachu" });
    expect(side(s, "JimBob").active).toBeNull();
    expect(side(s, "JimBob").discard).toEqual(["Pikachu"]);
    expect(active(s, "Bob").name).toBe("Rattata");
    expect(side(s, "Bob").discard).toEqual([]);
  });
});

describe("pattern 17: ability", () => {
  it("is an actor focus with no other change", () => {
    const s = last(
      parse(["Alice played Pidgeot ex to the Bench.", "Alice's Pidgeot ex used Quick Search."]),
    );
    expect(s.action).toMatchObject({
      type: "ability",
      player: A,
      pokemon: "Pidgeot ex",
      ability: "Quick Search",
    });
    expect(s.focus).toEqual([{ owner: A, zone: "bench", index: 0, tone: "actor" }]);
  });
});

describe("pattern 18: take prize", () => {
  it("N prize cards", () => {
    const s = last(parse("Alice took 2 Prize cards."));
    expect(s.action).toMatchObject({ type: "takePrize", player: A, count: 2 });
    expect(side(s, A).prizesLeft).toBe(4);
  });

  it("a Prize card", () => {
    const s = last(parse("Alice took a Prize card."));
    expect(s.action).toMatchObject({ type: "takePrize", count: 1 });
    expect(side(s, A).prizesLeft).toBe(5);
  });

  it("never goes below 0", () => {
    const s = last(parse(["Alice took 4 Prize cards.", "Alice took 4 Prize cards."]));
    expect(side(s, A).prizesLeft).toBe(0);
  });
});

describe("pattern 19: added to hand", () => {
  it("N cards", () => {
    const s = last(parse("2 cards were added to Alice's hand."));
    expect(s.action).toMatchObject({ type: "addToHand", player: A, count: 2 });
    expect(side(s, A).handEstimate).toBe(9);
  });

  it("a card", () => {
    const s = last(parse("a card was added to Bob's hand."));
    expect(s.action).toMatchObject({ type: "addToHand", player: B, count: 1 });
    expect(side(s, B).handEstimate).toBe(8);
  });

  it("a named card", () => {
    const s = last(parse("Ultra Ball was added to Alice's hand."));
    expect(s.action).toMatchObject({ type: "addToHand", player: A, count: 1 });
    expect(side(s, A).handEstimate).toBe(8);
  });
});

describe("pattern 20: detach", () => {
  const board = [
    "Alice played Pikachu to the Active Spot.",
    "Alice attached Basic Lightning Energy to Pikachu in the Active Spot.",
    "Alice attached Basic Fire Energy to Pikachu in the Active Spot.",
    "Alice attached Basic Fire Energy to Pikachu in the Active Spot.",
    "Alice attached Defiance Band to Pikachu in the Active Spot.",
  ];

  it("'P discarded X from P's Y' removes the Energy", () => {
    const s = last(parse([...board, "Alice discarded Basic Fire Energy from Alice's Pikachu."]));
    expect(s.action).toMatchObject({
      type: "detach",
      player: A,
      owner: A,
      card: "Basic Fire Energy",
      from: "Pikachu",
    });
    expect(active(s, A).energy).toEqual(["Basic Lightning Energy", "Basic Fire Energy"]);
    expect(side(s, A).discard).toEqual(["Basic Fire Energy"]);
  });

  it("'X was discarded from P's Y' removes a tool", () => {
    const s = last(parse([...board, "Defiance Band was discarded from Alice's Pikachu."]));
    expect(s.action).toMatchObject({
      type: "detach",
      owner: A,
      card: "Defiance Band",
      from: "Pikachu",
    });
    expect(active(s, A).tools).toEqual([]);
    expect(side(s, A).discard).toEqual(["Defiance Band"]);
  });

  it("'2 Basic Fire Energy' form removes 2", () => {
    const s = last(parse([...board, "2 Basic Fire Energy were discarded from Alice's Pikachu."]));
    expect(active(s, A).energy).toEqual(["Basic Lightning Energy"]);
    expect(side(s, A).discard).toEqual(["Basic Fire Energy", "Basic Fire Energy"]);
  });

  it("falls back to the last attached Energy when the exact name is not attached", () => {
    const s = last(parse([...board, "Double Turbo Energy was discarded from Alice's Pikachu."]));
    expect(active(s, A).energy).toEqual(["Basic Lightning Energy", "Basic Fire Energy"]);
    expect(side(s, A).discard).toHaveLength(1);
  });

  it("from the hand is a plain discard costing a card", () => {
    const s = last(parse("Alice discarded Nest Ball from Alice's hand."));
    expect(s.action).toMatchObject({ type: "detach", card: "Nest Ball", from: "hand" });
    expect(side(s, A).discard).toEqual(["Nest Ball"]);
    expect(side(s, A).handEstimate).toBe(6);
  });

  it("from the deck is a plain discard that leaves the hand alone", () => {
    const s = last(parse("Alice discarded Nest Ball from Alice's deck."));
    expect(s.action).toMatchObject({ type: "detach", card: "Nest Ball", from: "deck" });
    expect(side(s, A).discard).toEqual(["Nest Ball"]);
    expect(side(s, A).handEstimate).toBe(7);
  });
});

describe("pattern 21: stadium removed", () => {
  it("sends the stadium to its owner's discard", () => {
    const s = last(
      parse([
        "Bob played Levincia to the Stadium spot.",
        "Levincia was discarded from the Stadium.",
      ]),
    );
    expect(s.action).toMatchObject({ type: "stadiumRemoved" });
    expect(s.state.stadium).toBeNull();
    expect(side(s, B).discard).toEqual(["Levincia"]);
  });
});

describe("pattern 22-23: discard", () => {
  it("row 22: discarded N cards pushes placeholders and lowers hand", () => {
    const s = last(parse("Alice discarded 2 cards."));
    expect(s.action).toMatchObject({ type: "discard", player: A, count: 2, card: null });
    expect(side(s, A).discard).toEqual([UNKNOWN_CARD, UNKNOWN_CARD]);
    expect(side(s, A).handEstimate).toBe(5);
  });

  it("row 23: discarded X pushes the named card", () => {
    const s = last(parse("Alice discarded Nest Ball."));
    expect(s.action).toMatchObject({ type: "discard", player: A, card: "Nest Ball" });
    expect(side(s, A).discard).toEqual(["Nest Ball"]);
    expect(side(s, A).handEstimate).toBe(6);
  });

  it("hand never goes below 0", () => {
    const s = last(parse("Alice discarded 20 cards."));
    expect(side(s, A).handEstimate).toBe(0);
  });
});

describe("pattern 24-26: hand to deck", () => {
  it("row 24: put N cards on the bottom of their deck", () => {
    const s = last(parse("Alice put 4 cards on the bottom of their deck."));
    expect(s.action).toMatchObject({ type: "handToDeck", player: A, count: 4 });
    expect(side(s, A).handEstimate).toBe(3);
  });

  it("row 25: shuffled N cards into their deck", () => {
    const s = last(parse("Bob shuffled 3 cards into their deck."));
    expect(s.action).toMatchObject({ type: "handToDeck", player: B, count: 3 });
    expect(side(s, B).handEstimate).toBe(4);
  });

  it("row 26: moved N cards to their deck", () => {
    const s = last(parse("Alice moved Alice's 2 cards to their deck."));
    expect(s.action).toMatchObject({ type: "handToDeck", player: A, count: 2 });
    expect(side(s, A).handEstimate).toBe(5);
  });
});

describe("pattern 27-28: switch", () => {
  const board = [
    "Bob played Rattata to the Active Spot.",
    "Bob played Pidgey to the Bench.",
    "Bob played Zubat to the Bench.",
    "Bob's Rattata is now Poisoned.",
  ];

  it("row 27: swaps the old Active into the slot and clears its conditions", () => {
    const s = last(parse([...board, "Bob's Zubat is now in the Active Spot."]));
    expect(s.action).toMatchObject({ type: "switch", owner: B, pokemon: "Zubat" });
    expect(active(s, B).name).toBe("Zubat");
    expect(benchNames(s, B)).toEqual(["Pidgey", "Rattata"]);
    expect(bench(s, B, 1).conditions).toEqual([]);
  });

  it("row 28: 'switched X to the Active Spot' behaves the same", () => {
    const s = last(parse([...board, "Bob switched Pidgey to the Active Spot."]));
    expect(s.action).toMatchObject({ type: "switch", owner: B, pokemon: "Pidgey" });
    expect(active(s, B).name).toBe("Pidgey");
    expect(benchNames(s, B)).toEqual(["Rattata", "Zubat"]);
  });

  it("promotion with no Active removes it from the bench", () => {
    const s = last(
      parse([
        "Bob played Pidgey to the Bench.",
        "Bob played Zubat to the Bench.",
        "Bob's Pidgey is now in the Active Spot.",
      ]),
    );
    expect(active(s, B).name).toBe("Pidgey");
    expect(benchNames(s, B)).toEqual(["Zubat"]);
  });

  it("a Pokémon not on the board is created Active; old Active goes to the bench end", () => {
    const s = last(parse([...board, "Bob's Mew is now in the Active Spot."]));
    expect(active(s, B).name).toBe("Mew");
    expect(benchNames(s, B)).toEqual(["Pidgey", "Zubat", "Rattata"]);
    expect(bench(s, B, 2).conditions).toEqual([]);
  });

  it("promoting the current Active changes nothing", () => {
    const s = last(parse([...board, "Bob's Rattata is now in the Active Spot."]));
    expect(active(s, B).name).toBe("Rattata");
    expect(benchNames(s, B)).toEqual(["Pidgey", "Zubat"]);
  });

  it("keeps uids stable through a swap", () => {
    const before = last(parse(board));
    const after = last(parse([...board, "Bob's Zubat is now in the Active Spot."]));
    expect(active(after, B).uid).toBe(bench(before, B, 1).uid);
    expect(bench(after, B, 1).uid).toBe(active(before, B).uid);
  });
});

describe("pattern 29: place counters", () => {
  const board = ["Bob played Rattata to the Active Spot."];

  it("adds N x 10 damage", () => {
    const s = last(parse([...board, "2 damage counters were placed on Bob's Rattata."]));
    expect(s.action).toMatchObject({
      type: "placeCounters",
      owner: B,
      pokemon: "Rattata",
      counters: 2,
      condition: null,
    });
    expect(active(s, B).damage).toBe(20);
  });

  it("singular 'a damage counter'", () => {
    const s = last(parse([...board, "1 damage counter was placed on Bob's Rattata."]));
    expect(active(s, B).damage).toBe(10);
  });

  it("with a Special Condition also adds the condition", () => {
    const s = last(
      parse([
        ...board,
        "1 damage counter was placed on Bob's Rattata because of Special Condition Poisoned.",
      ]),
    );
    expect(s.action).toMatchObject({
      type: "placeCounters",
      owner: B,
      pokemon: "Rattata",
      counters: 1,
      condition: "Poisoned",
    });
    expect(active(s, B).damage).toBe(10);
    expect(active(s, B).conditions).toEqual(["Poisoned"]);
  });
});

describe("pattern 30-31: conditions", () => {
  const board = ["Bob played Rattata to the Active Spot."];

  it("row 30: is now <Condition>", () => {
    const s = last(parse([...board, "Bob's Rattata is now Burned."]));
    expect(s.action).toMatchObject({
      type: "condition",
      owner: B,
      pokemon: "Rattata",
      condition: "Burned",
    });
    expect(active(s, B).conditions).toEqual(["Burned"]);
  });

  it("does not duplicate a condition", () => {
    const s = last(
      parse([...board, "Bob's Rattata is now Burned.", "Bob's Rattata is now Burned."]),
    );
    expect(active(s, B).conditions).toEqual(["Burned"]);
  });

  it("row 31: is no longer <Condition>", () => {
    const s = last(
      parse([...board, "Bob's Rattata is now Confused.", "Bob's Rattata is no longer Confused."]),
    );
    expect(s.action).toMatchObject({
      type: "conditionRemoved",
      owner: B,
      pokemon: "Rattata",
      condition: "Confused",
    });
    expect(active(s, B).conditions).toEqual([]);
  });

  it("row 31: recovered from <Condition>", () => {
    const s = last(
      parse([...board, "Bob's Rattata is now Asleep.", "Bob's Rattata recovered from Asleep."]),
    );
    expect(s.action).toMatchObject({ type: "conditionRemoved", condition: "Asleep" });
    expect(active(s, B).conditions).toEqual([]);
  });
});

describe("pattern 32: Lost Zone", () => {
  it("named cards split on ', ' and ' and '", () => {
    const s = last(parse("Alice moved Ultra Ball, Nest Ball and Iono to the Lost Zone."));
    expect(s.action).toMatchObject({
      type: "lostZone",
      owner: A,
      count: 3,
      cards: ["Ultra Ball", "Nest Ball", "Iono"],
    });
    expect(side(s, A).lostZone).toEqual(["Ultra Ball", "Nest Ball", "Iono"]);
  });

  it("'N cards' pushes placeholders that a following list fills", () => {
    const placeholders = last(parse("- Alice put 2 cards in the Lost Zone."));
    expect(placeholders.action).toMatchObject({ type: "lostZone", owner: A, count: 2, cards: [] });
    expect(side(placeholders, A).lostZone).toEqual([UNKNOWN_CARD, UNKNOWN_CARD]);

    const filled = last(
      parse(["- Alice put 2 cards in the Lost Zone.", "   • Super Rod, Nest Ball"]),
    );
    expect(side(filled, A).lostZone).toEqual(["Super Rod", "Nest Ball"]);
    expect(filled.details).toContain("Super Rod, Nest Ball");
  });
});

describe("pattern 33-34: win and concede", () => {
  it("row 33: wins", () => {
    const s = last(parse("All Prize cards taken. Alice wins."));
    expect(s.action).toMatchObject({ type: "win", player: A });
    expect(s.state.winner).toBe(A);
  });

  it("row 34: concede sets the other player as winner", () => {
    const s = last(parse("Bob conceded."));
    expect(s.action).toMatchObject({ type: "concede", player: B });
    expect(s.state.winner).toBe(A);
  });

  it("concede by the first player makes the second the winner", () => {
    const s = last(parse("Alice conceded."));
    expect(s.state.winner).toBe(B);
  });
});

describe("pattern 35: end turn", () => {
  it("is recorded with no board change", () => {
    const r = parse(["Alice played Pikachu to the Active Spot.", "Alice ended their turn."]);
    const s = last(r);
    expect(s.action).toMatchObject({ type: "endTurn", player: A });
    const prev = must(r.steps.at(-2));
    expect(s.state.players).toEqual(prev.state.players);
  });
});

describe("pattern 36: heal", () => {
  const board = [
    "Alice played Pikachu to the Active Spot.",
    "2 damage counters were placed on Alice's Pikachu.",
  ];

  it("reduces damage", () => {
    const s = last(parse([...board, "Alice healed 10 damage from Alice's Pikachu."]));
    expect(s.action).toMatchObject({ type: "heal", owner: A, pokemon: "Pikachu", amount: 10 });
    expect(active(s, A).damage).toBe(10);
  });

  it("clamps at 0", () => {
    const s = last(parse([...board, "Alice healed 90 damage from Alice's Pikachu."]));
    expect(s.action).toMatchObject({ type: "heal", amount: 90 });
    expect(active(s, A).damage).toBe(0);
  });
});

describe("pattern 37: info", () => {
  it.each([
    "Bob chose heads for the opening coin flip.",
    "Alice won the coin toss.",
    "Alice decided to go first.",
  ])("%s", (line) => {
    const s = last(parse(line));
    expect(s.action).toMatchObject({ type: "info" });
  });

  it("header coin lines are info and not reported as unknown", () => {
    const r = parse();
    expect(r.steps.filter((x) => x.action.type === "info").length).toBeGreaterThanOrEqual(2);
    expect(r.diagnostics.unknownLines).toEqual([]);
  });
});

describe("unknown fallback", () => {
  it("keeps the step, changes nothing and records a diagnostic", () => {
    const r = parse(["Alice played Pikachu to the Active Spot.", "Alice did something strange."]);
    const s = last(r);
    const prev = must(r.steps.at(-2));
    expect(s.action).toMatchObject({ type: "unknown" });
    expect(s.state.players).toEqual(prev.state.players);
    expect(r.diagnostics.unknownLines).toEqual([
      { lineNo: FIRST_BODY_LINE + 1, text: "Alice did something strange." },
    ]);
  });

  it("lines with no player prefix are unknown too", () => {
    const r = parse(["Alice ended their turn.", "Something unexpected happened."]);
    expect(last(r).action).toMatchObject({ type: "unknown" });
    expect(r.diagnostics.unknownLines).toEqual([
      { lineNo: FIRST_BODY_LINE + 1, text: "Something unexpected happened." },
    ]);
  });
});

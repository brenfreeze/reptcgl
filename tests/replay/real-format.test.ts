// Line formats seen in real TCG Live exports (tests/fixtures/real-001.txt) that the synthetic
// sample doesn't use.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { active, bench, benchNames, last, parse, parseText, side } from "./helpers";

const setup = [
  "Alice played Pikachu to the Active Spot.",
  "Bob played Eevee to the Active Spot.",
  "Bob played Pidgey to the Bench.",
];

describe("real-export line formats", () => {
  it("curly apostrophes (Bob’s) still parse as attacks", () => {
    const r = parse([...setup, "Alice's Pikachu used Zap on Bob’s Eevee for 30 damage."]);
    expect(last(r).action).toMatchObject({ type: "attack", owner: "Bob", target: "Eevee" });
    expect(active(last(r), "Bob").damage).toBe(30);
  });

  it("bare 'X's Turn' headers start turns, numbered per player", () => {
    const r = parse(["Alice's Turn", "Alice ended their turn.", "Bob's Turn", "Alice's Turn"]);
    const starts = r.turnStarts.map((i) => r.steps[i]?.action);
    expect(starts.slice(1)).toEqual([
      { type: "turnStart", number: 1, player: "Alice" },
      { type: "turnStart", number: 1, player: "Bob" },
      { type: "turnStart", number: 2, player: "Alice" },
    ]);
    expect(r.diagnostics.unknownLines).toEqual([]);
  });

  it("turn order falls back to the first bare turn header", () => {
    const r = parseText(
      [
        "Bob drew 7 cards for the opening hand.",
        "Alice drew 7 cards for the opening hand.",
        "Alice's Turn",
      ].join("\n"),
    );
    expect(r.players).toEqual(["Alice", "Bob"]);
  });

  it.each(["Alice flipped a coin and it landed on heads.", "Risky Ruins was activated."])(
    "%s → info",
    (line) => {
      expect(last(parse([...setup, line])).action).toEqual({ type: "info" });
    },
  );

  it("'put N damage counters on' ignores a wrong possessive when that owner lacks the Pokémon", () => {
    const r = parse([...setup, "Alice put 6 damage counters on Alice's Pidgey."]);
    expect(last(r).action).toMatchObject({ type: "placeCounters", owner: "Bob", counters: 6 });
    expect(bench(last(r), "Bob", 0).damage).toBe(60);
  });

  it("'put N damage counters on' prefers the subject when both players have that Pokémon", () => {
    const r = parse([
      ...setup,
      "Alice played Meowth ex to the Bench.",
      "Bob played Meowth ex to the Bench.",
      "Bob put 2 damage counters on Alice's Meowth ex.",
    ]);
    expect(benchNames(last(r), "Bob")).toEqual(["Pidgey", "Meowth ex"]);
    expect(bench(last(r), "Bob", 1).damage).toBe(20);
    expect(bench(last(r), "Alice", 0).damage).toBe(0);
  });

  it("repeated counters on same-named Pokémon spread to the least-damaged, newest one", () => {
    const r = parse([
      ...setup,
      "Alice played Dreepy to the Bench.",
      "Alice played Dreepy to the Bench.",
      "Alice put 2 damage counters on Alice's Dreepy.",
      "Alice put 2 damage counters on Alice's Dreepy.",
    ]);
    expect(side(last(r), "Alice").bench.map((m) => m.damage)).toEqual([20, 20]);
  });

  it("'moved N damage counters from X to Y' moves damage to the other side", () => {
    const r = parse([
      ...setup,
      "Alice put 2 damage counters on Alice's Pikachu.",
      "Alice moved 2 damage counters from Alice's Pikachu to Alice's Eevee.",
    ]);
    expect(last(r).action).toMatchObject({
      type: "moveCounters",
      from: { owner: "Alice", pokemon: "Pikachu" },
      to: { owner: "Bob", pokemon: "Eevee" },
    });
    expect(active(last(r), "Alice").damage).toBe(0);
    expect(active(last(r), "Bob").damage).toBe(20);
  });

  it("'was switched with … to become the Active Pokémon' switches", () => {
    const r = parse([
      ...setup,
      "Alice played Boss's Orders.",
      "- Bob's Pidgey was switched with Bob's Eevee to become the Active Pokémon.",
      "Bob's Pidgey is now in the Active Spot.",
    ]);
    expect(active(last(r), "Bob").name).toBe("Pidgey");
    expect(benchNames(last(r), "Bob")).toEqual(["Eevee"]);
    expect(r.diagnostics.unknownLines).toEqual([]);
  });

  it("'shuffled <named cards> into their deck' lowers the hand by the number named", () => {
    const r = parse([
      ...setup,
      "Alice played Lillie's Determination.",
      "- Alice shuffled Iono and Arven into their deck.",
    ]);
    expect(last(r).action).toEqual({
      type: "handToDeck",
      player: "Alice",
      count: 2,
      cards: ["Iono", "Arven"],
    });
  });

  it("'moved P's N cards to their hand' adds to the hand and folds the list", () => {
    const r = parse([
      ...setup,
      "Alice played Tarragon.",
      "- Alice moved Alice's 3 cards to their hand.",
      "   • Riolu, Basic Fighting Energy, Basic Fighting Energy",
    ]);
    const s = last(r);
    expect(s.action).toMatchObject({ type: "addToHand", player: "Alice", count: 3 });
    expect(s.details).toEqual(["Riolu, Basic Fighting Energy, Basic Fighting Energy"]);
  });

  it("'drew 2 cards and played them to the Bench' places the listed Pokémon", () => {
    const r = parse([
      ...setup,
      "Alice played Buddy-Buddy Poffin.",
      "- Alice drew 2 cards and played them to the Bench.",
      "   • Dreepy, Dreepy",
    ]);
    const s = last(r);
    expect(s.action).toMatchObject({ type: "searchToBoard", card: null, count: 2 });
    expect(benchNames(s, "Alice")).toEqual(["Dreepy", "Dreepy"]);
    expect(s.focus.filter((f) => f.tone === "actor")).toHaveLength(2);
  });

  it("'played <Pokémon in play>.' is an Ability, not a Trainer", () => {
    const r = parse([...setup, "Bob played Pidgey."]);
    expect(last(r).action).toMatchObject({ type: "ability", pokemon: "Pidgey" });
    expect(side(last(r), "Bob").discard).toEqual([]);
  });
});

describe("lines restating discards fold instead of double-counting", () => {
  const ko = [
    ...setup,
    "Bob played Dreepy to the Bench.",
    "Alice attached Basic Lightning Energy to Pikachu in the Active Spot.",
    "Alice evolved Pikachu to Raichu in the Active Spot.",
    "Bob's Eevee used Tackle on Alice's Raichu for 200 damage.",
    "Alice's Raichu was Knocked Out!",
  ];

  it("'X was discarded from <KO'd Pokémon>' after a KO", () => {
    const r = parse([...ko, "Basic Lightning Energy was discarded from Alice's Raichu."]);
    const s = last(r);
    expect(s.action.type).toBe("knockOut");
    expect(s.details).toEqual(["Basic Lightning Energy was discarded from Alice's Raichu."]);
    expect(side(s, "Alice").discard).toEqual(["Pikachu", "Raichu", "Basic Lightning Energy"]);
  });

  it("'N cards were discarded from <KO'd Pokémon>' plus its list", () => {
    const r = parse([
      ...ko,
      "- 2 cards were discarded from Alice's Raichu.",
      "   • Basic Lightning Energy, Pikachu",
    ]);
    expect(last(r).details).toHaveLength(2);
    expect(side(last(r), "Alice").discard).toHaveLength(3);
  });

  it("a later, unrelated discard from the same Pokémon name still counts", () => {
    const r = parse([
      ...ko,
      "Bob took a Prize card.",
      "Alice played Raichu to the Bench.",
      "Alice attached Basic Lightning Energy to Raichu on the Bench.",
      "Basic Lightning Energy was discarded from Alice's Raichu.",
    ]);
    expect(last(r).action.type).toBe("detach");
  });

  it("'P discarded <old Stadium>' right after a Stadium replacement", () => {
    const r = parse([
      ...setup,
      "Alice played Risky Ruins to the Stadium spot.",
      "Bob played Gravity Mountain to the Stadium spot.",
      "- Alice discarded Risky Ruins.",
    ]);
    const s = last(r);
    expect(s.action).toMatchObject({ type: "stadium", card: "Gravity Mountain" });
    expect(side(s, "Alice").discard).toEqual(["Risky Ruins"]);
    expect(s.details).toEqual(["Alice discarded Risky Ruins."]);
  });
});

describe("golden: real-001.txt (current TCG Live export format)", () => {
  const r = parseText(readFileSync(join(__dirname, "../fixtures/real-001.txt"), "utf8"));
  const fin = last(r);
  const P = "PedroMZFC";
  const B = "brenfreeze";

  it("players, owner, winner, turns, diagnostics", () => {
    expect(r.players).toEqual([P, B]);
    expect(r.logOwner).toBe(B);
    expect(fin.state.winner).toBe(B);
    expect(r.turnStarts).toHaveLength(13);
    expect(r.diagnostics.unknownLines).toEqual([]);
  });

  it("prizes and damage dealt (every attack line has a curly apostrophe)", () => {
    expect(side(fin, P).prizesLeft).toBe(1);
    expect(side(fin, B).prizesLeft).toBe(0);
    expect(side(fin, P).damageDealt).toBe(130 * 3 + 330);
    expect(side(fin, B).damageDealt).toBe(10 * 3 + 70 + 200 + 200);
  });

  it("final boards", () => {
    expect(side(fin, P).active).toBeNull();
    expect(side(fin, P).bench.map((m) => [m.name, m.damage])).toEqual([
      ["Meowth ex", 20],
      ["Riolu", 0],
      ["Riolu", 0],
    ]);
    expect(bench(fin, P, 1).tools).toEqual(["Maximum Belt"]);
    expect(active(fin, B)).toMatchObject({ name: "Dragapult ex", damage: 0 });
    expect(active(fin, B).evolvedFrom).toEqual(["Dreepy", "Drakloak"]);
    expect(fin.state.stadium).toEqual({ name: "Jamming Tower", owner: B });
  });

  it("Okidogi took Risky Ruins + two Phantom Dive spreads before its KO", () => {
    const ko = r.steps.find((s) => s.action.type === "knockOut" && s.action.pokemon === "Okidogi");
    const before = r.steps[(ko?.index ?? 0) - 1];
    expect(before && side(before, P).bench.find((m) => m.name === "Okidogi")?.damage).toBe(140);
  });
});

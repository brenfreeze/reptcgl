import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  abilitiesThisTurn,
  captionFor,
  selectedCards,
  turnCount,
  turnStatus,
  coinFlip,
  playedTrainer,
  usedAbility,
  cardCategory,
  pct,
  handChanceLabel,
  hiddenLabel,
  colorOf,
  energyPip,
  groupPile,
  koSteps,
  sides,
  splitName,
  splitPlayerNames,
  stepDelayMs,
  stepTag,
  turnSegments,
} from "@/components/replay/view";
import { isParseError, parseReplay, UNKNOWN_CARD, type Replay } from "@/lib/replay";
import { SAMPLE_LOG } from "@/lib/samples";
import { initialCursor, usePlayback } from "@/stores/playback";

const fixture = readFileSync(join(__dirname, "../fixtures/sample-battle.txt"), "utf8");
const parsed = parseReplay(fixture);
if (isParseError(parsed)) throw new Error(parsed.error);
const replay: Replay = parsed;

describe("view helpers", () => {
  it("bundled SAMPLE_LOG equals the golden fixture", () => {
    expect(SAMPLE_LOG).toBe(fixture);
  });

  it("colors: first player blue (p1), second red (p2)", () => {
    expect(colorOf(replay, "TidePool88")).toBe("p1");
    expect(colorOf(replay, "Rowan_K")).toBe("p2");
  });

  it("log owner sits at the bottom; flip swaps", () => {
    expect(sides(replay, false)).toEqual(["TidePool88", "Rowan_K"]);
    expect(sides(replay, true)).toEqual(["Rowan_K", "TidePool88"]);
  });

  it.each([
    ["Charizard ex", "Charizard", "ex"],
    ["Raikou V", "Raikou", "V"],
    ["Arceus VSTAR", "Arceus", "VSTAR"],
    ["Pidgey", "Pidgey", ""],
  ])("splitName(%s)", (name, base, suffix) => {
    expect(splitName(name)).toEqual({ base, suffix });
  });

  it("energy pips: basic types get a letter + color, special Energy is outlined", () => {
    expect(energyPip("Basic Fire Energy")).toMatchObject({ letter: "R", color: "var(--e-fire)" });
    expect(energyPip("Basic Lightning Energy")).toMatchObject({ letter: "L", darkInk: true });
    expect(energyPip("Double Turbo Energy")).toMatchObject({ letter: "D", color: null });
  });

  it("tags and playback delays", () => {
    const attack = replay.steps.find((s) => s.action.type === "attack")!;
    expect(stepTag(attack.action)).toBe("ATK");
    expect(stepDelayMs(attack.action, 1)).toBe(1500);
    expect(stepDelayMs({ type: "turnStart", number: 1, player: "x" }, 2)).toBe(600);
    expect(stepDelayMs({ type: "info" }, 0.5)).toBe(1400);
  });

  it("captions: turn headers become a sentence", () => {
    const t1 = replay.steps[replay.turnStarts[1]!]!;
    expect(captionFor(t1)).toBe("TidePool88's turn 1 begins.");
  });

  it("turn segments cover every step exactly once", () => {
    const segs = turnSegments(replay);
    expect(segs).toHaveLength(9);
    expect(segs[0]).toMatchObject({ start: 0, label: "Setup", player: null });
    expect(segs[1]).toMatchObject({ label: "T1", player: "TidePool88" });
    segs.forEach((s, i) => expect(s.start).toBe(i === 0 ? 0 : segs[i - 1]!.end));
    expect(segs.at(-1)!.end).toBe(replay.steps.length);
  });

  it("KO ticks", () => {
    expect(koSteps(replay)).toHaveLength(4);
  });

  it("pile grouping: most recent first, unknown flagged", () => {
    expect(groupPile(["A", "B", "A", UNKNOWN_CARD])).toEqual([
      { name: UNKNOWN_CARD, count: 1, unknown: true },
      { name: "A", count: 2, unknown: false },
      { name: "B", count: 1, unknown: false },
    ]);
  });

  it("splitPlayerNames handles prefix names (longest first)", () => {
    expect(splitPlayerNames("Ash_K attacked Ash's Pikachu", ["Ash", "Ash_K"])).toEqual([
      { text: "Ash_K", player: "Ash_K" },
      { text: " attacked ", player: null },
      { text: "Ash", player: "Ash" },
      { text: "'s Pikachu", player: null },
    ]);
  });
});

describe("playback store", () => {
  it("loads at the first real turn; seek clamps and pauses; turnBy jumps", () => {
    const s = usePlayback.getState();
    expect(s.load("")).toBe("Paste a battle log first.");
    expect(s.load("nonsense")).toMatch(/Couldn't find two players/);
    expect(s.load(fixture)).toBeNull();
    const st = usePlayback.getState();
    expect(st.cursor).toBe(initialCursor(st.replay!));
    expect(st.replay!.steps[st.cursor]!.state.turn).toEqual({ number: 1, player: "TidePool88" });
    st.play();
    expect(usePlayback.getState().playing).toBe(true);
    st.seek(99999);
    expect(usePlayback.getState()).toMatchObject({
      cursor: replay.steps.length - 1,
      playing: false,
    });
    st.turnBy(-1);
    expect(usePlayback.getState().cursor).toBe(replay.turnStarts.at(-1));
    st.play(); // at… not the end now; play from here
    st.seek(replay.steps.length - 1);
    st.play(); // at the end → restarts from 0
    expect(usePlayback.getState().cursor).toBe(0);
    st.seek(replay.steps.length - 2);
    st.play();
    st.advance();
    expect(usePlayback.getState()).toMatchObject({
      cursor: replay.steps.length - 1,
      playing: false,
    });
  });
});

describe("cardCategory", () => {
  const onBoard = replay.steps
    .flatMap((st) => Object.values(st.state.players))
    .flatMap((P) => [P.active, ...P.bench])
    .find((p) => p !== null && p !== undefined)!;
  it("prefers the image category", () => {
    expect(cardCategory("Anything", replay, { category: "Energy" })).toBe("Energy");
    expect(cardCategory(onBoard.name, replay, { category: "Trainer" })).toBe("Trainer");
  });
  it("falls back to name and board heuristics", () => {
    expect(cardCategory("Basic Fire Energy", replay, null)).toBe("Energy");
    expect(cardCategory("Double Turbo Energy", replay, { category: null })).toBe("Energy");
    expect(cardCategory(onBoard.name, replay, undefined)).toBe("Pokemon");
    expect(cardCategory("Definitely Not A Pokemon Item", replay, null)).toBe("Trainer");
  });
});

describe("table helpers", () => {
  const real = (() => {
    const r = parseReplay(readFileSync(join(__dirname, "../fixtures/real-001.txt"), "utf8"));
    if (isParseError(r)) throw new Error(r.error);
    return r;
  })();
  const at = (text: string, from = 0) =>
    real.steps.findIndex((s, i) => i >= from && s.text === text);

  it("playedTrainer covers the Trainer's line and its sub-lines, not the next top-level line", () => {
    const pad = at("brenfreeze played Poké Pad.");
    expect(playedTrainer(real, pad)).toMatchObject({ player: "brenfreeze", card: "Poké Pad" });
    expect(playedTrainer(real, pad + 1)).toMatchObject({ card: "Poké Pad", step: pad }); // drew Munkidori
    expect(playedTrainer(real, at("brenfreeze played Munkidori to the Bench."))).toBeNull();
  });

  it("usedAbility finds the Pokémon by uid during its effect lines", () => {
    const i = at("brenfreeze's Meowth ex used Last-Ditch Catch.");
    const a = usedAbility(real, i)!;
    expect(a).toMatchObject({ owner: "brenfreeze", ability: "Last-Ditch Catch" });
    const mons = [
      real.steps[i]!.state.players["brenfreeze"]!.active,
      ...real.steps[i]!.state.players["brenfreeze"]!.bench,
    ];
    expect(mons.find((m) => m?.uid === a.uid)?.name).toBe("Meowth ex");
    expect(usedAbility(real, i + 1)?.uid).toBe(a.uid); // "- brenfreeze drew Judge."
  });

  it("coinFlip: stated results, and the opening toss inferred from the call", () => {
    const heads = at("brenfreeze flipped a coin and it landed on heads.");
    expect(coinFlip(real, heads)).toEqual({ result: "heads" });
    expect(coinFlip(real, at("brenfreeze flipped a coin and it landed on tails."))).toEqual({
      result: "tails",
    });
    // PedroMZFC chose heads and won the toss → heads.
    expect(coinFlip(real, at("PedroMZFC chose heads for the opening coin flip."))).toEqual({
      result: null,
    });
    expect(coinFlip(real, at("PedroMZFC won the coin toss."))).toEqual({ result: "heads" });
    // Sample: TidePool88 chose heads, Rowan_K won → tails.
    expect(
      coinFlip(
        replay,
        replay.steps.findIndex((s) => s.text === "Rowan_K won the coin toss."),
      ),
    ).toEqual({
      result: "tails",
    });
    expect(coinFlip(real, at("brenfreeze drew Crushing Hammer."))).toBeNull();
  });
});

describe("selectedCards and abilitiesThisTurn", () => {
  const real = (() => {
    const r = parseReplay(readFileSync(join(__dirname, "../fixtures/real-001.txt"), "utf8"));
    if (isParseError(r)) throw new Error(r.error);
    return r;
  })();
  const at = (text: string, from = 0) =>
    real.steps.findIndex((s, i) => i >= from && s.text === text);

  it("Poké Pad: nothing on the play line, then the searched card under it", () => {
    const pad = at("brenfreeze played Poké Pad.");
    expect(selectedCards(real, pad)).toEqual({
      anchor: { kind: "trainer", player: "brenfreeze" },
      cards: [],
    });
    expect(selectedCards(real, pad + 1)?.cards).toEqual([
      { name: "Munkidori", kind: "drew", step: pad + 1 },
    ]);
  });

  it("Ultra Ball: the two discards (from the revealed list), then the Pokémon it fetched", () => {
    const ub = at("brenfreeze played Ultra Ball.");
    const fetched = at("brenfreeze drew Drakloak.", ub);
    const cards = selectedCards(real, fetched)!.cards.map((c) => `${c.kind} ${c.name}`);
    expect(cards).toEqual([
      "discarded Ultra Ball",
      "discarded Buddy-Buddy Poffin",
      "drew Drakloak",
    ]);
  });

  it("Crispin: the Energy it drew and the one it attached straight from the deck", () => {
    const r = parseReplay(readFileSync(join(__dirname, "../fixtures/real-002.txt"), "utf8"));
    if (isParseError(r)) throw new Error(r.error);
    const crispin = r.steps.findIndex((s) => s.text === "brenfreeze played Crispin.");
    expect(selectedCards(r, crispin + 2)?.cards).toEqual([
      { name: "Basic Lightning Energy", kind: "drew", step: crispin + 1 },
      { name: "Basic Psychic Energy", kind: "attached", step: crispin + 2, to: "Enamorus" },
    ]);
  });

  it("an Ability's draw sits under the Pokémon (anchor by uid)", () => {
    const i = at("brenfreeze's Meowth ex used Last-Ditch Catch.");
    const s = selectedCards(real, i + 1)!;
    expect(s.anchor).toMatchObject({ kind: "ability", owner: "brenfreeze" });
    expect(s.cards.map((c) => c.name)).toEqual(["Judge"]);
  });

  it("the opponent's unrevealed draws come back as null names", () => {
    const i = at("PedroMZFC's Fezandipiti ex used Flip the Script.");
    const s = selectedCards(real, i + 1)!;
    expect(s.cards).toHaveLength(3);
    expect(s.cards.every((c) => c.name === null && c.kind === "drew")).toBe(true);
  });

  it("not a Trainer/Ability chain → null", () => {
    expect(selectedCards(real, at("brenfreeze played Munkidori to the Bench."))).toBeNull();
  });

  it("abilities stay marked for the rest of the turn and clear at the next turn", () => {
    const first = at("brenfreeze's Drakloak used Recon Directive.");
    const uid = usedAbility(real, first)!.uid;
    expect(abilitiesThisTurn(real, first).get(uid)).toMatchObject({ current: true });
    const later = at("brenfreeze played Buddy-Buddy Poffin.", first); // same turn, later
    expect(later).toBeGreaterThan(first);
    expect(abilitiesThisTurn(real, later).get(uid)).toMatchObject({
      ability: "Recon Directive",
      current: false,
    });
    const nextTurn = real.turnStarts.find((t) => t > first)!;
    expect(abilitiesThisTurn(real, nextTurn).size).toBe(0);
  });
});

describe("opponent read formatting", () => {
  it("pct never shows a real chance as 0% or 100%", () => {
    expect(pct(0)).toBe("0%");
    expect(pct(0.004)).toBe("<1%");
    expect(pct(0.456)).toBe("46%");
    expect(pct(0.999)).toBe(">99%");
    expect(pct(1)).toBe("100%");
  });
  it("handChanceLabel", () => {
    expect(handChanceLabel({ handChanceMin: 0.2, handChanceMax: 0.5 }, 3)).toBe("20%–50%");
    expect(handChanceLabel({ handChanceMin: 0.2, handChanceMax: null }, 3)).toBe("≥ 20%");
    expect(handChanceLabel({ handChanceMin: 0.2, handChanceMax: 0.5 }, 0)).toBe("—");
  });
  it("hiddenLabel", () => {
    expect(hiddenLabel({ hiddenMin: 2, hiddenMax: 3 })).toBe("2–3 hidden");
    expect(hiddenLabel({ hiddenMin: 2, hiddenMax: 2 })).toBe("2 hidden");
    expect(hiddenLabel({ hiddenMin: 2, hiddenMax: null })).toBe("≥ 2 hidden");
  });
});

describe("turnCount and turnStatus", () => {
  const r = (() => {
    const x = parseReplay(readFileSync(join(__dirname, "../fixtures/real-002.txt"), "utf8"));
    if (isParseError(x)) throw new Error(x.error);
    return x;
  })();
  const at = (text: string) => r.steps.findIndex((s) => s.text === text);

  it("counts each side's own turns", () => {
    expect(turnCount(r, 0, "brenfreeze")).toBe(0);
    const i = at("brenfreeze played Lillie's Determination.");
    expect(turnCount(r, i, "brenfreeze")).toBe(2);
    expect(turnCount(r, i, "asandy0")).toBe(1);
  });

  it("tracks the once-per-turn actions of the player on turn only", () => {
    const i = at("brenfreeze played Lillie's Determination.");
    expect(turnStatus(r, i, "brenfreeze")).toEqual({
      onTurn: true,
      trainers: ["Lillie's Determination"],
      energy: true,
      retreat: false,
      stadium: false,
    });
    expect(turnStatus(r, i, "asandy0").onTurn).toBe(false);
    expect(
      turnStatus(r, at("brenfreeze retreated Landorus to the Bench."), "brenfreeze").retreat,
    ).toBe(true);
  });

  it("Energy attached by an effect isn't the turn's attachment", () => {
    const crispin = at("brenfreeze played Crispin.");
    // Crispin attaches Basic Psychic Energy from the deck (a sub-line), not from the hand.
    const st = turnStatus(r, crispin + 2, "brenfreeze");
    expect(st.trainers).toContain("Crispin");
    expect(st.energy).toBe(false);
  });
});

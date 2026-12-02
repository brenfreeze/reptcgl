// Line → Action, using the ordered pattern table of PRD §6.3. First match wins; order matters.
import { findPokemon, mention, resolveLoose } from "./board";
import {
  ACTIVATED,
  COIN,
  COUNTER_CONDITION,
  COUNTERS,
  HEAL_AMOUNT,
  HEAL_WORD,
  SETUP,
  STADIUM_GONE,
  TURN,
  type Patterns,
} from "./patterns";
import type { Action, GameState, Line, PlayerId, SpecialCondition, Zone } from "./types";

export interface ClassifyContext {
  players: readonly PlayerId[];
  re: Patterns;
  /** Board BEFORE this line, used for free-text Pokémon mentions and stadium checks. */
  state: GameState;
  /** Turns each player has started so far; numbers bare "Alice's Turn" headers. */
  turnsTaken: Readonly<Record<PlayerId, number>>;
}

/** "a" / "an" / "one" → 1, digits → number, anything else → 0. */
export const countWord = (s: string | undefined) =>
  s && /^(a|an|one)$/i.test(s) ? 1 : Number.parseInt(s ?? "", 10) || 0;

const zoneOf = (s: string | undefined): Zone => (s && /Active/.test(s) ? "active" : "bench");

/** The player whose name starts the line ("Alice drew…" / "Alice's Pikachu…"), if any. */
export function actorOf(text: string, players: readonly PlayerId[]): PlayerId | null {
  // Longest first so "Ash_K" wins over "Ash".
  const sorted = [...players].sort((a, b) => b.length - a.length);
  return sorted.find((p) => text.startsWith(`${p} `) || text.startsWith(`${p}'s `)) ?? null;
}

export function classify(line: Line, ctx: ClassifyContext): Action {
  const { re, players, state, turnsTaken } = ctx;
  const other = (p: PlayerId) => players.find((x) => x !== p) ?? p;
  const t = line.text;
  const fromHand = line.depth === 0;
  let m: RegExpMatchArray | null;
  // Capture groups are always present when the regex matched; `g` narrows away `undefined`.
  const g = (i: number) => m?.[i] ?? "";

  if ((m = t.match(TURN))) return { type: "turnStart", number: Number(g(1)), player: g(2) };
  if (SETUP.test(t)) return { type: "turnStart", number: 0, player: null };
  if ((m = t.match(re.bareTurn)))
    return { type: "turnStart", number: (turnsTaken[g(1)] ?? 0) + 1, player: g(1) };
  if ((m = t.match(re.opening))) return { type: "openingHand", player: g(1), count: Number(g(2)) };
  if ((m = t.match(re.mulligan)))
    return { type: "draw", player: g(1), count: countWord(g(2)), card: null, listed: true };
  if ((m = t.match(re.drewPlayed))) {
    // "drew 2 cards and played them to the Bench" names the cards in a following list.
    const counted = g(2).match(/^(\d+) cards?$/);
    return counted
      ? {
          type: "searchToBoard",
          player: g(1),
          card: null,
          count: Number(counted[1]),
          zone: zoneOf(g(3)),
        }
      : { type: "searchToBoard", player: g(1), card: g(2), count: 1, zone: zoneOf(g(3)) };
  }
  if ((m = t.match(re.drewN)))
    return { type: "draw", player: g(1), count: Number(g(2)), card: null, listed: true };
  if ((m = t.match(re.drewA)))
    return { type: "draw", player: g(1), count: 1, card: null, listed: false };
  if ((m = t.match(re.drewNamed)))
    return { type: "draw", player: g(1), count: 1, card: g(2), listed: false };
  if ((m = t.match(re.stadium)))
    return { type: "stadium", player: g(1), card: g(2), fromHand, replaced: state.stadium };
  if ((m = t.match(re.playTo)))
    return { type: "playPokemon", player: g(1), card: g(2), zone: zoneOf(g(3)), fromHand };
  if ((m = t.match(re.played))) {
    // "brenfreeze played Dudunsparce." names a Pokémon already in play: it's using an Ability.
    if (findPokemon(state, g(1), g(2)))
      return { type: "ability", player: g(1), pokemon: g(2), ability: "" };
    // "Venom_89 played Team Rocket's Factory." names the Stadium in play: using its effect.
    if (state.stadium && state.stadium.name === g(2))
      return { type: "useStadium", player: g(1), card: g(2) };
    return { type: "playTrainer", player: g(1), card: g(2), fromHand };
  }
  if ((m = t.match(re.attach)))
    return {
      type: "attach",
      player: g(1),
      owner: g(3) || g(1),
      card: g(2),
      target: g(4),
      zone: zoneOf(g(5)),
      fromHand,
    };
  if ((m = t.match(re.evolve)))
    return { type: "evolve", player: g(1), from: g(2), to: g(3), zone: zoneOf(g(4)) };
  if ((m = t.match(re.retreat))) return { type: "retreat", player: g(1), pokemon: g(2) };
  if ((m = t.match(re.attack)))
    return {
      type: "attack",
      player: g(1),
      attacker: g(2),
      attack: g(3),
      owner: g(4),
      target: g(5),
      damage: Number(g(6)),
    };
  if ((m = t.match(re.knockOut))) return { type: "knockOut", owner: g(1), pokemon: g(2) };
  if ((m = t.match(re.used)))
    return { type: "ability", player: g(1), pokemon: g(2), ability: g(3) };
  if ((m = t.match(re.tookDamage))) {
    const mon = findPokemon(state, g(1), g(2));
    return {
      type: "placeCounters",
      owner: g(1),
      pokemon: mon?.mon.name ?? g(2),
      uid: mon?.mon.uid ?? null,
      counters: Number(g(3)) / 10,
      condition: null,
    };
  }
  if ((m = t.match(re.putCounters))) {
    // The possessive in these lines is unreliable (see resolveLoose); the subject is a better hint.
    const counters = countWord(g(2));
    const target = resolveLoose(state, [g(1), g(3), other(g(3))], g(4), "fresh");
    const owner = target?.owner ?? g(3);
    return {
      type: "placeCounters",
      owner,
      pokemon: target?.mon.name ?? g(4),
      uid: target?.mon.uid ?? null,
      counters,
      condition: null,
    };
  }
  if ((m = t.match(re.moveCounters))) {
    const counters = countWord(g(2));
    const from = resolveLoose(state, [g(1), g(3), other(g(3))], g(4), "source", counters * 10);
    const fromOwner = from?.owner ?? g(3);
    // Moving counters almost always targets the other side (Munkidori's Adrena-Brain).
    const to = resolveLoose(state, [other(fromOwner), g(5), fromOwner], g(6), "fresh");
    return {
      type: "moveCounters",
      player: g(1),
      counters,
      from: { owner: fromOwner, pokemon: from?.mon.name ?? g(4), uid: from?.mon.uid ?? null },
      to: { owner: to?.owner ?? g(5), pokemon: to?.mon.name ?? g(6), uid: to?.mon.uid ?? null },
    };
  }
  if ((m = t.match(re.prize))) return { type: "takePrize", player: g(1), count: countWord(g(2)) };
  if ((m = t.match(re.added)))
    return {
      type: "addToHand",
      player: g(4),
      count: g(1) ? 1 : g(2) ? Number(g(2)) : 1,
      card: g(3) || null,
      listed: false,
    };
  if ((m = t.match(re.movedToHand)))
    return {
      type: "addToHand",
      player: g(2),
      count: Number(g(3)),
      card: null,
      listed: true,
      fromDiscard: true,
    };
  if ((m = t.match(re.movedNamedToHand)))
    return {
      type: "addToHand",
      player: g(2),
      count: 1,
      card: g(3),
      listed: false,
      fromDiscard: true,
    };
  if ((m = t.match(re.discardFromBy)))
    return { type: "detach", player: g(1), owner: g(3), card: g(2), from: g(4) };
  if ((m = t.match(re.discardFrom)))
    return { type: "detach", player: null, owner: g(2), card: g(1), from: g(3) };
  if (STADIUM_GONE.test(t) && state.stadium) return { type: "stadiumRemoved" };
  if ((m = t.match(re.discardN)))
    return { type: "discard", player: g(1), count: Number(g(2)), card: null };
  if ((m = t.match(re.discardNamed)))
    return { type: "discard", player: g(1), count: 1, card: g(2) };
  if ((m = t.match(re.bottom))) return { type: "handToDeck", player: g(1), count: Number(g(2)) };
  if ((m = t.match(re.shuffleIn)))
    return { type: "handToDeck", player: g(1), count: g(2) === "a" ? 1 : Number(g(2)) };
  if ((m = t.match(re.shuffleNamedIn)))
    return {
      type: "handToDeck",
      player: g(1),
      count: splitCards(g(2)).length,
      cards: splitCards(g(2)),
    };
  if ((m = t.match(re.movedToDeck)))
    return { type: "handToDeck", player: g(2), count: Number(g(3)) };
  if ((m = t.match(re.switchedWith))) return { type: "switch", owner: g(1), pokemon: g(2) };
  if ((m = t.match(re.nowActive))) return { type: "switch", owner: g(1), pokemon: g(2) };
  if ((m = t.match(re.switchTo))) return { type: "switch", owner: g(2) || g(1), pokemon: g(3) };

  if ((m = t.match(COUNTERS))) {
    const target = mention(state, players, g(2));
    if (target) {
      const sc = t.match(COUNTER_CONDITION)?.[1];
      return {
        type: "placeCounters",
        owner: target.owner,
        pokemon: target.mon.name,
        uid: target.mon.uid,
        counters: countWord(g(1)),
        condition: sc ? normalizeCondition(sc) : null,
      };
    }
  }

  if ((m = t.match(re.condition)))
    return {
      type: "condition",
      owner: g(1),
      pokemon: g(2),
      condition: normalizeCondition(g(3)),
    };
  if ((m = t.match(re.conditionRemoved)))
    return {
      type: "conditionRemoved",
      owner: g(1),
      pokemon: g(2),
      condition: normalizeCondition(g(3)),
    };

  if ((m = t.match(re.lostZone))) {
    const owner = g(2) || g(1) || actorOf(t, players);
    if (owner) {
      const what = g(3);
      const counted = what.match(/^(\d+) cards?$/);
      if (counted) return { type: "lostZone", owner, count: Number(counted[1]), cards: [] };
      const cards = splitCards(what);
      return { type: "lostZone", owner, count: cards.length, cards };
    }
  }

  if ((m = t.match(re.win))) return { type: "win", player: g(1) };
  if ((m = t.match(re.concede))) return { type: "concede", player: g(1) };
  if ((m = t.match(re.endTurn))) return { type: "endTurn", player: g(1) };

  if (HEAL_WORD.test(t)) {
    const amount = t.match(HEAL_AMOUNT)?.[1];
    const target = amount ? mention(state, players, t) : null;
    if (amount && target)
      return {
        type: "heal",
        owner: target.owner,
        pokemon: target.mon.name,
        amount: Number(amount),
      };
  }

  if (COIN.test(t) || ACTIVATED.test(t)) return { type: "info" };
  return { type: "unknown" };
}

function normalizeCondition(s: string): SpecialCondition {
  const c = s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
  return c as SpecialCondition;
}

/** "A, B and C" → ["A", "B", "C"] */
export const splitCards = (s: string) => s.split(/,\s*|\s+and\s+/).filter(Boolean);

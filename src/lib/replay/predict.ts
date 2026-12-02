// What a replay reveals about a player's hidden cards (their hand, deck and Prize cards), using
// only steps up to the cursor. Pure: no React, DOM or fetch.
import { UNKNOWN_CARD, type GameState, type PlayerId, type Pokemon, type Replay } from "./types";
import { deckCount } from "./derived";

export interface CardRead {
  name: string;
  /** Fewest copies they must run: the most copies visible at one moment so far. */
  seen: number;
  /** Copies visible right now: in play, discard pile, Lost Zone, their Stadium, named in hand. */
  visible: number;
  /** Named copies in their hand right now (revealed when they entered it). */
  inHand: number;
  /** Copies that must be hidden now (deck, Prize cards or unnamed hand): seen − visible. */
  hiddenMin: number;
  /** Copies that could be hidden under the 4-copy rule; null = no limit (Basic Energy). */
  hiddenMax: number | null;
  /** Chance at least one hidden copy is in the unnamed part of the hand, for hiddenMin copies. */
  handChanceMin: number;
  /** The same if they run the maximum (4); null = no limit. */
  handChanceMax: number | null;
}

export interface PlayerRead {
  player: PlayerId;
  handSize: number;
  /** Named cards in their hand right now. */
  handKnown: string[];
  handUnknown: number;
  deckSize: number;
  prizesLeft: number;
  /** Cards we can't see: deck + Prize cards + unnamed hand. */
  hiddenPool: number;
  /** Sum of `seen`: how much of the 60-card list is known. */
  seenTotal: number;
  /** Every card seen so far, most likely in hand first. */
  cards: CardRead[];
}

export const MAX_COPIES = 4;
const isBasicEnergy = (name: string) => /^Basic .*Energy$/i.test(name);

/** Copies of each card visible for `player` in this snapshot. */
export function visibleCards(state: GameState, player: PlayerId): Map<string, number> {
  const out = new Map<string, number>();
  const add = (n: string) => {
    if (n && n !== UNKNOWN_CARD) out.set(n, (out.get(n) ?? 0) + 1);
  };
  const p = state.players[player];
  if (!p) return out;
  const addMon = (m: Pokemon | null) => {
    if (!m) return;
    add(m.name);
    m.evolvedFrom.forEach(add);
    m.energy.forEach(add);
    m.tools.forEach(add);
  };
  addMon(p.active);
  p.bench.forEach(addMon);
  p.hand.forEach(add);
  p.discard.forEach(add);
  p.lostZone.forEach(add);
  if (state.stadium?.owner === player) add(state.stadium.name);
  return out;
}

/** P(at least one of `copies` hidden cards is among `drawn` cards taken from a pool of `pool`). */
export function chanceAtLeastOne(copies: number, drawn: number, pool: number): number {
  if (copies <= 0 || drawn <= 0 || pool <= 0) return 0;
  if (copies + drawn > pool) return 1;
  // 1 − C(pool − copies, drawn) / C(pool, drawn), as a running product (no big numbers).
  let none = 1;
  for (let i = 0; i < drawn; i++) none *= (pool - copies - i) / (pool - i);
  return Math.min(1, Math.max(0, 1 - none));
}

export function readPlayer(replay: Replay, index: number, player: PlayerId): PlayerRead | null {
  const last = Math.min(Math.max(index, 0), replay.steps.length - 1);
  const state = replay.steps[last]?.state;
  const p = state?.players[player];
  if (!state || !p) return null;

  // Most copies visible at once, up to the cursor (snapshots share structure, so this is cheap).
  const seen = new Map<string, number>();
  for (let i = 0; i <= last; i++) {
    const s = replay.steps[i]?.state;
    if (!s) continue;
    for (const [name, n] of visibleCards(s, player))
      seen.set(name, Math.max(seen.get(name) ?? 0, n));
  }

  const visible = visibleCards(state, player);
  const handKnown = p.hand.filter((c) => c !== UNKNOWN_CARD);
  const inHand = new Map<string, number>();
  for (const c of handKnown) inHand.set(c, (inHand.get(c) ?? 0) + 1);
  const handUnknown = p.hand.length - handKnown.length;
  const deckSize = deckCount(state, player);
  const hiddenPool = deckSize + p.prizesLeft + handUnknown;

  const cards: CardRead[] = [...seen].map(([name, s]) => {
    const v = visible.get(name) ?? 0;
    const hiddenMin = Math.max(0, s - v);
    const hiddenMax = isBasicEnergy(name) ? null : Math.max(hiddenMin, MAX_COPIES - v);
    return {
      name,
      seen: s,
      visible: v,
      inHand: inHand.get(name) ?? 0,
      hiddenMin,
      hiddenMax,
      handChanceMin: chanceAtLeastOne(hiddenMin, handUnknown, hiddenPool),
      handChanceMax:
        hiddenMax === null ? null : chanceAtLeastOne(hiddenMax, handUnknown, hiddenPool),
    };
  });
  cards.sort(
    (a, b) =>
      b.inHand - a.inHand ||
      b.handChanceMin - a.handChanceMin ||
      b.hiddenMin - a.hiddenMin ||
      a.name.localeCompare(b.name),
  );

  return {
    player,
    handSize: p.hand.length,
    handKnown,
    handUnknown,
    deckSize,
    prizesLeft: p.prizesLeft,
    hiddenPool,
    seenTotal: [...seen.values()].reduce((a, b) => a + b, 0),
    cards,
  };
}

// Values derived from a GameState snapshot (no extra parsing).
import { UNKNOWN_CARD, type GameState, type PlayerId, type Pokemon, type Step } from "./types";

export const DECK_SIZE = 60;

/** Cards a player has in play: each Pokémon plus the cards under and attached to it. */
export function cardsInPlay(state: GameState, player: PlayerId): number {
  const p = state.players[player];
  if (!p) return 0;
  const mons = p.active ? [p.active, ...p.bench] : p.bench;
  return mons.reduce((n, m) => n + 1 + m.evolvedFrom.length + m.energy.length + m.tools.length, 0);
}

/**
 * Estimated cards left in the deck: 60 minus every card accounted for elsewhere (hand, in play,
 * discard, Lost Zone, remaining Prize cards, a Stadium they own in play). Approximate, like the
 * hand estimate, and never negative.
 */
export function deckCount(state: GameState, player: PlayerId): number {
  const p = state.players[player];
  if (!p) return 0;
  const stadium = state.stadium?.owner === player ? 1 : 0;
  const elsewhere =
    p.handEstimate +
    cardsInPlay(state, player) +
    p.discard.length +
    p.lostZone.length +
    p.prizesLeft +
    stadium;
  return Math.max(0, DECK_SIZE - elsewhere);
}

/** Every distinct card name appearing in any snapshot, sorted. */
export function cardNames(steps: readonly Step[]): string[] {
  const names = new Set<string>();
  const add = (n: string) => {
    if (n && n !== UNKNOWN_CARD) names.add(n);
  };
  const addPokemon = (p: Pokemon | null) => {
    if (!p) return;
    add(p.name);
    p.evolvedFrom.forEach(add);
    p.energy.forEach(add);
    p.tools.forEach(add);
  };
  // Snapshots share structure (Immer), so skip pile arrays already walked.
  const seen = new WeakSet<object>();
  const addAll = (xs: readonly string[]) => {
    if (seen.has(xs)) return;
    seen.add(xs);
    xs.forEach(add);
  };
  for (const step of steps) {
    const { players, stadium } = step.state;
    if (stadium) add(stadium.name);
    for (const p of Object.values(players)) {
      addPokemon(p.active);
      p.bench.forEach(addPokemon);
      addAll(p.hand);
      addAll(p.discard);
      addAll(p.lostZone);
    }
  }
  return [...names].sort();
}

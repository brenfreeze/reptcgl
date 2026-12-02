import { cardNames } from "@/lib/replay/derived";
import type { Replay } from "@/lib/replay/types";

/** Every distinct card name appearing in any snapshot of the replay, sorted. */
export function collectCardNames(replay: Replay): string[] {
  return cardNames(replay.steps);
}

/** Card name → the attack and Ability names it uses in this replay. */
export type CardHints = Record<string, string[]>;

/**
 * Moves each Pokémon uses in the log ("Mega Rayquaza ex used Ruler's Roar"). Several cards share a
 * name (four different Thundurus), so these pick the printing actually in play.
 */
export function collectCardHints(replay: Replay): CardHints {
  const moves = new Map<string, Set<string>>();
  const add = (name: string, move: string) => {
    if (!name || !move) return;
    const set = moves.get(name) ?? new Set<string>();
    set.add(move);
    moves.set(name, set);
  };
  for (const { action } of replay.steps) {
    if (action.type === "attack") add(action.attacker, action.attack);
    else if (action.type === "ability") add(action.pokemon, action.ability);
  }
  return Object.fromEntries([...moves].map(([n, s]) => [n, [...s].sort()]));
}

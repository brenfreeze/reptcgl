import { buildReplay } from "./build";
import type { ParseError, Replay } from "./types";

export * from "./types";
export { EMPTY_LOG_ERROR, NO_PLAYERS_ERROR } from "./build";

/** Parse a raw TCG Live battle log. Never throws: unexpected failures become a ParseError. */
export function parseReplay(text: string): Replay | ParseError {
  try {
    return buildReplay(text);
  } catch (e) {
    return { error: `Couldn't read that log (${e instanceof Error ? e.message : String(e)}).` };
  }
}
export { cardsInPlay, DECK_SIZE, deckCount } from "./derived";
export { chanceAtLeastOne, MAX_COPIES, readPlayer, visibleCards } from "./predict";
export type { CardRead, PlayerRead } from "./predict";
export { gameStats } from "./stats";
export type { BestCard, GameStats, PlayerStats } from "./stats";

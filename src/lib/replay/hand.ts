// Hand bookkeeping. A hand is a list of card names, UNKNOWN_CARD where the log doesn't say.
// These work on Immer drafts and plain arrays alike.
import { sameName } from "./board";
import { UNKNOWN_CARD } from "./types";

const lastIndex = (hand: string[], pred: (c: string) => boolean) => {
  for (let i = hand.length - 1; i >= 0; i--) if (pred(hand[i] ?? "")) return i;
  return -1;
};

/**
 * A card left the hand (played, attached, discarded). Prefer the named card, then an unrevealed
 * one, then the oldest card, so the count stays right even when names were missed.
 */
export function removeCard(hand: string[], name: string) {
  let i = lastIndex(hand, (c) => sameName(c, name));
  if (i < 0) i = lastIndex(hand, (c) => c === UNKNOWN_CARD);
  if (i < 0 && hand.length) i = 0;
  if (i >= 0) hand.splice(i, 1);
}

/** N unnamed cards left the hand: unrevealed ones first, then the oldest. */
export function removeCount(hand: string[], n: number) {
  for (let k = 0; k < n && hand.length; k++) {
    const i = lastIndex(hand, (c) => c === UNKNOWN_CARD);
    hand.splice(i >= 0 ? i : 0, 1);
  }
}

/**
 * The hand after the listed cards left it, starting from the hand before the step. A listed card
 * that isn't in hand and has no unrevealed slot to account for it came from somewhere else
 * (e.g. Dudunsparce shuffling itself in from the Bench), so it removes nothing.
 */
export function withoutListed(before: readonly string[], names: readonly string[]): string[] {
  const hand = [...before];
  for (const name of names) {
    let i = lastIndex(hand, (c) => sameName(c, name));
    if (i < 0) i = lastIndex(hand, (c) => c === UNKNOWN_CARD);
    if (i >= 0) hand.splice(i, 1);
  }
  return hand;
}

export const unknownCards = (n: number): string[] => Array.from({ length: n }, () => UNKNOWN_CARD);

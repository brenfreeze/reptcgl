// Regex builders for TCG Live log lines (PRD §6.3). Ported from reference/prototype.html `const R`.
import type { PlayerId } from "./types";

export const COND = "Poisoned|Burned|Asleep|Paralyzed|Confused";

export const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Player-independent patterns. */
export const TURN = /^Turn # (\d+) - (.+)'s Turn/;
export const SETUP = /^Setup$/i;
export const COIN = /coin (?:flip|toss)|flipped (?:a|\d+) coins?|decided to go/i;
/** "Risky Ruins was activated." — a Stadium/ability trigger header; its effect follows as sub-lines. */
export const ACTIVATED = /^(.+?) was activated\.?$/;
export const STADIUM_GONE = /discarded from the Stadium/i;
export const COUNTERS =
  /\b(\d+|an?|one) damage counters? (?:was|were|is|are) (?:placed|put) on (.+)/i;
export const COUNTER_CONDITION = new RegExp(`Special Condition (${COND})`, "i");
export const HEAL_WORD = /\bheal(?:s|ed)?\b/i;
export const HEAL_AMOUNT = /(\d+) damage/;
export const BREAKDOWN = [
  /^damage breakdown/i,
  /^(base|total) damage/i,
  /:\s*[+\-−×x]?\s*\d+\s*damage/i,
];
export const DRAWN_COUNT = /^\d+ drawn cards?\.?$/i;
/** A revealed card list never contains one of these verbs. */
export const LIST_VERB = /\b(was|were|is|are|wins|took)\b/i;

/**
 * Build the player-dependent patterns. `PP` in a source string becomes a capturing group that
 * alternates the escaped player names, longest first, and only matches at the start of the line or
 * after whitespace, so "JimBob's" never matches player "Bob".
 */
export function buildPatterns(players: readonly PlayerId[]) {
  const alt = [...players]
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp)
    .join("|");
  const P = `((?<=^|\\s)(?:${alt}))`;
  const re = (s: string, flags = "") => new RegExp(s.split("PP").join(P), flags);

  return {
    opening: re(`^PP drew (\\d+) cards for the opening hand`),
    mulligan: re(`^PP drew (\\d+|a|one) more cards? because`, "i"),
    drewPlayed: re(`^PP drew (.+?) and played (?:it|them) to the (Bench|Active Spot)`),
    bareTurn: re(`^PP's Turn\\.?$`),
    drewN: re(`^PP drew (\\d+) cards?\\b`),
    drewA: re(`^PP drew a card`),
    drewNamed: re(`^PP drew (.+?)\\.?$`),
    stadium: re(`^PP played (.+?) to the Stadium`),
    playTo: re(`^PP played (.+?) to the (Bench|Active Spot)`),
    played: re(`^PP played (.+?)\\.?$`),
    attach: re(`^PP attached (.+?) to (?:PP's )?(.+?) (in the Active Spot|on the Bench)`),
    evolve: re(`^PP evolved (.+?) to (.+?) (in the Active Spot|on the Bench)`),
    retreat: re(`^PP retreated (.+?) to the Bench`),
    attack: re(`^PP's (.+?) used (.+?) on PP's (.+?) for (\\d+) damage`),
    knockOut: re(`PP's (.+?) was Knocked Out`),
    used: re(`^PP's (.+?) used (.+?)\\.?$`),
    // Recoil and similar: "- Venom_89's Zapdos took 60 damage." (no attacker named)
    tookDamage: re(`^PP's (.+?) took (\\d+) damage\\.?$`),
    putCounters: re(`^PP put (\\d+|an?|one) damage counters? on PP's (.+?)\\.?$`, "i"),
    moveCounters: re(
      `^PP moved (\\d+|an?|one) damage counters? from PP's (.+?) to PP's (.+?)\\.?$`,
      "i",
    ),
    prize: re(`^PP took (a|\\d+) Prize cards?`, "i"),
    added: re(`^(?:(an?|one) cards?|(\\d+) cards|(.+?)) (?:was|were) added to PP's hand`, "i"),
    movedToHand: re(`^PP moved PP's (\\d+) cards? to their hand`),
    movedNamedToHand: re(`^PP moved PP's (.+?) to their hand\\.?$`),
    discardFromBy: re(`^PP discarded (.+?) from PP's (.+?)\\.?$`),
    discardFrom: re(`^(.+?) (?:was|were) discarded from PP's (.+?)\\.?$`),
    discardN: re(`^PP discarded (\\d+) cards?`),
    discardNamed: re(`^PP discarded (.+?)\\.?$`),
    bottom: re(`^PP put (\\d+) cards? on the bottom of their deck`),
    shuffleIn: re(`^PP shuffled (\\d+|a) cards? into their deck`),
    shuffleNamedIn: re(`^PP shuffled (.+?) into their deck`),
    movedToDeck: re(`^PP moved PP's (\\d+) cards? to their deck`),
    nowActive: re(
      `PP's (.+?) (?:is now in|was moved to|moved to|became) the Active (?:Spot|Pokémon)`,
    ),
    switchedWith: re(
      `^PP's (.+?) was switched with PP's (.+?) to become the Active (?:Spot|Pokémon)`,
    ),
    switchTo: re(`^PP (?:switched|moved) (?:PP's )?(.+?) (?:in)?to the Active Spot`),
    condition: re(`PP's (.+?) is now (${COND})`),
    conditionRemoved: re(
      `PP's (.+?) (?:is no longer|recovered from(?: being)?|was cured of(?: being)?) (${COND})`,
    ),
    lostZone: re(`(?:^PP )?(?:moved|put|sent) (?:PP's )?(.+?) (?:in|into|to) the Lost Zone`),
    win: re(`PP wins\\b`),
    concede: re(`^PP conceded`),
    endTurn: re(`^PP ended their turn`),
    shuffle: re(`^PP shuffled their (?:deck|hand|cards)`),
  };
}

export type Patterns = ReturnType<typeof buildPatterns>;

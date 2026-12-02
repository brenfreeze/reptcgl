// Pure domain types for the replay parser (PRD §6.1). No React / DOM / fetch in lib/replay.

export type PlayerId = string; // in-game username

export type SpecialCondition = "Poisoned" | "Burned" | "Asleep" | "Paralyzed" | "Confused";
export const SPECIAL_CONDITIONS: readonly SpecialCondition[] = [
  "Poisoned",
  "Burned",
  "Asleep",
  "Paralyzed",
  "Confused",
];

/** Placeholder pushed into discard / lostZone when the log gives a count but not the names. */
export const UNKNOWN_CARD = "(unrevealed)";

export type Zone = "active" | "bench";

export interface Pokemon {
  uid: number; // stable across steps; React key
  name: string; // current (top) card name
  evolvedFrom: string[]; // bottom → top
  energy: string[];
  tools: string[];
  damage: number; // HP
  conditions: SpecialCondition[];
}

export interface PlayerState {
  active: Pokemon | null;
  bench: Pokemon[];
  prizesLeft: number;
  handEstimate: number;
  /**
   * Cards in hand, oldest first. Named where the log reveals them (the log owner's draws, revealed
   * lists); UNKNOWN_CARD otherwise. Always `hand.length === handEstimate`. The opponent's hand is
   * mostly UNKNOWN_CARD and the UI keeps it hidden.
   */
  hand: string[];
  /**
   * The Active Pokémon has retreated but the new Active isn't named yet (the retreat cost is
   * being paid). It stays in `active` until the log names the new Active; then it swaps into that
   * Pokémon's Bench slot. The UI shows it beside the Active Spot.
   */
  retreating: boolean;
  discard: string[];
  lostZone: string[];
  damageDealt: number;
}

export interface GameState {
  players: Record<PlayerId, PlayerState>;
  stadium: { name: string; owner: PlayerId } | null;
  turn: { number: number; player: PlayerId | null }; // 0 / null = Setup
  winner: PlayerId | null;
  /** Next Pokémon uid to hand out. Lives in state so `reduce` stays pure. */
  nextUid: number;
}

export type FocusTone = "actor" | "hit" | "ko";
export interface Focus {
  owner: PlayerId;
  zone: Zone;
  index: number;
  tone: FocusTone;
  amount?: number;
  name?: string;
}

/** One action per row of the PRD §6.3 pattern table. `player` = who acts; `owner` = whose Pokémon. */
export type Action =
  | { type: "turnStart"; number: number; player: PlayerId | null } // rows 1–2 (Setup = 0/null)
  | { type: "openingHand"; player: PlayerId; count: number } // row 3
  // rows 4, 6, 7, 8. `card` set for a named draw; `listed` = a revealed card list may follow.
  | { type: "draw"; player: PlayerId; count: number; card: string | null; listed: boolean }
  // row 5. `card` null = "drew N cards and played them to the Bench": a following list names them.
  | { type: "searchToBoard"; player: PlayerId; card: string | null; count: number; zone: Zone }
  // row 9. `replaced` = the Stadium this one knocked out (goes to its owner's discard).
  | {
      type: "stadium";
      player: PlayerId;
      card: string;
      fromHand: boolean;
      replaced: { name: string; owner: PlayerId } | null;
    }
  | { type: "playPokemon"; player: PlayerId; card: string; zone: Zone; fromHand: boolean } // row 10
  | { type: "playTrainer"; player: PlayerId; card: string; fromHand: boolean } // row 11
  | { type: "useStadium"; player: PlayerId; card: string } // "P played <the Stadium in play>."
  | {
      type: "attach";
      player: PlayerId;
      owner: PlayerId;
      card: string;
      target: string;
      zone: Zone;
      fromHand: boolean;
    } // row 12
  | { type: "evolve"; player: PlayerId; from: string; to: string; zone: Zone } // row 13
  | { type: "retreat"; player: PlayerId; pokemon: string } // row 14
  | {
      type: "attack";
      player: PlayerId;
      attacker: string;
      attack: string;
      owner: PlayerId; // defender's owner
      target: string;
      damage: number;
    } // row 15
  | { type: "knockOut"; owner: PlayerId; pokemon: string } // row 16
  | { type: "ability"; player: PlayerId; pokemon: string; ability: string } // row 17
  | { type: "takePrize"; player: PlayerId; count: number } // row 18
  // row 19 (+ Tarragon-style "moved P's N cards to their hand"; `listed` = a card list may follow)
  // `card` set when the line names it ("Night Stretcher was added to P's hand").
  | {
      type: "addToHand";
      player: PlayerId;
      count: number;
      card: string | null;
      listed: boolean;
      fromDiscard?: boolean; // "moved P's … to their hand" (Night Stretcher, Tarragon)
    }
  // row 20. `from` is a Pokémon name, or "hand" / "deck" for a plain discard.
  | {
      type: "detach";
      player: PlayerId | null;
      owner: PlayerId;
      card: string;
      from: string;
      /** Which same-named Pokémon, when build.ts could tell (the one holding the listed cards). */
      uid?: number;
    }
  | { type: "stadiumRemoved" } // row 21
  // rows 22–23. `card` null = unnamed count (placeholders pushed, list may fill them).
  | { type: "discard"; player: PlayerId; count: number; card: string | null }
  // rows 24–26. `cards` set when the line names them ("shuffled Boss's Orders into their deck").
  | { type: "handToDeck"; player: PlayerId; count: number; cards?: string[] }
  // rows 27–28. `uid`: which same-named Bench Pokémon, when build.ts could tell from later lines.
  | { type: "switch"; owner: PlayerId; pokemon: string; uid?: number }
  // row 29. `uid` pins the exact Pokémon when the classifier resolved it on the board.
  | {
      type: "placeCounters";
      owner: PlayerId;
      pokemon: string;
      uid: number | null;
      counters: number;
      condition: SpecialCondition | null;
    }
  // "P moved N damage counters from P's X to P's Y" (e.g. Munkidori's Adrena-Brain)
  | {
      type: "moveCounters";
      player: PlayerId;
      counters: number;
      from: { owner: PlayerId; pokemon: string; uid: number | null };
      to: { owner: PlayerId; pokemon: string; uid: number | null };
    }
  | { type: "condition"; owner: PlayerId; pokemon: string; condition: SpecialCondition } // row 30
  | { type: "conditionRemoved"; owner: PlayerId; pokemon: string; condition: SpecialCondition } // row 31
  // row 32. `cards` empty + count > 0 = unnamed count (placeholders, list may fill them).
  | { type: "lostZone"; owner: PlayerId; count: number; cards: string[] }
  | { type: "win"; player: PlayerId } // row 33
  | { type: "concede"; player: PlayerId } // row 34
  | { type: "endTurn"; player: PlayerId } // row 35
  | { type: "heal"; owner: PlayerId; pokemon: string; amount: number } // row 36
  | { type: "info" } // row 37
  | { type: "unknown" };

export type ActionType = Action["type"];

/** A card id from a log exported with IDs on: `at` is where the card's name starts in `Line.text`. */
export interface CardRef {
  id: string; // TCG Live id, lowercased: "sv9_56", "zsv10-5_86"
  at: number;
}

/** A lexed input line. */
export interface Line {
  text: string; // bullet glyphs and card ids stripped, trimmed
  depth: number; // 0 = top level, capped at 3
  lineNo: number; // 1-based line number in the source text
  refs?: CardRef[]; // card ids that preceded names on this line
}

export interface Step {
  index: number;
  lineNo: number;
  text: string;
  depth: number;
  details: string[];
  action: Action;
  focus: Focus[];
  state: GameState; // full snapshot AFTER this step
}

export interface Replay {
  players: [PlayerId, PlayerId]; // [goesFirst, goesSecond]
  logOwner: PlayerId;
  steps: Step[];
  turnStarts: number[];
  /** Card name → TCG Live ids seen for it, first seen first. Empty unless the log has IDs on. */
  cardIds: Record<string, string[]>;
  diagnostics: { unknownLines: { lineNo: number; text: string }[] };
}

export interface ParseError {
  error: string;
}

export const isParseError = (r: Replay | ParseError): r is ParseError => "error" in r;

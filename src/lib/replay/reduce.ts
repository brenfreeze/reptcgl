// (GameState, Action) → GameState, immutably via Immer. Also reports which tiles to highlight.
import { freeze, produce, type Draft } from "immer";
import { findByUid, findPokemon, sameName, type Found } from "./board";
import type { Action, Focus, GameState, PlayerId, PlayerState, Pokemon, Zone } from "./types";
import { UNKNOWN_CARD } from "./types";
import { removeCard, removeCount, unknownCards } from "./hand";

export const STARTING_PRIZES = 6;

export function initialState(players: readonly PlayerId[]): GameState {
  const ps: Record<PlayerId, PlayerState> = {};
  for (const p of players) {
    ps[p] = {
      active: null,
      bench: [],
      prizesLeft: STARTING_PRIZES,
      handEstimate: 0,
      hand: [],
      retreating: false,
      discard: [],
      lostZone: [],
      damageDealt: 0,
    };
  }
  return freeze(
    { players: ps, stadium: null, turn: { number: 0, player: null }, winner: null, nextUid: 1 },
    true,
  );
}

export interface Reduced {
  state: GameState;
  focus: Focus[];
}

type S = Draft<GameState>;

const at = (f: Found, tone: Focus["tone"], extra?: Partial<Focus>): Focus => ({
  owner: f.owner,
  zone: f.zone,
  index: f.index,
  tone,
  ...extra,
});

function newMon(s: S, name: string): Pokemon {
  return {
    uid: s.nextUid++,
    name,
    evolvedFrom: [],
    energy: [],
    tools: [],
    damage: 0,
    conditions: [],
  };
}

/** The player's hand on the draft (empty array if the player is unknown). */
const handOf = (s: S, owner: PlayerId): string[] => s.players[owner]?.hand ?? [];

/** Find, or create in the hinted zone so the board stays consistent (never throws). */
function ensure(s: S, owner: PlayerId, name: string, zone?: Zone): Found | null {
  const found = findPokemon(s as GameState, owner, name, zone);
  if (found) return found;
  const p = s.players[owner];
  if (!p) return null;
  const mon = newMon(s, name);
  if (zone === "active" && !p.active) {
    p.active = mon;
    return { owner, zone: "active", index: 0, mon };
  }
  p.bench.push(mon);
  return { owner, zone: "bench", index: p.bench.length - 1, mon };
}

/** Put a new Pokémon into play. A new Active pushes the old one to the Bench. */
function place(s: S, owner: PlayerId, name: string, zone: Zone): Found | null {
  const p = s.players[owner];
  if (!p) return null;
  const mon = newMon(s, name);
  if (zone === "active") {
    if (p.active) p.bench.push(p.active);
    p.active = mon;
    return { owner, zone: "active", index: 0, mon };
  }
  p.bench.push(mon);
  return { owner, zone: "bench", index: p.bench.length - 1, mon };
}

/** Make `name` the Active Pokémon. The old Active takes the slot it left (or the end of the Bench). */
function promote(s: S, owner: PlayerId, name: string, uid?: number): Found | null {
  const p = s.players[owner];
  if (!p) return null;
  p.retreating = false; // a new Active is named: any retreat completes here
  const byUid = uid === undefined ? -1 : p.bench.findIndex((m) => m.uid === uid);
  const i = byUid >= 0 ? byUid : p.bench.findIndex((m) => sameName(m.name, name));
  // TCG Live only says "X is now in the Active Spot" when a Pokémon moves there. If the Active is
  // already an X, it's a different copy of X coming up from the Bench (two Mega Rayquaza ex):
  // swap them. Only with no X on the Bench is the line a no-op.
  if (p.active && sameName(p.active.name, name) && i < 0)
    return { owner, zone: "active", index: 0, mon: p.active };
  const mon = p.bench[i] ?? newMon(s, name);
  const old = p.active;
  if (old) old.conditions = [];
  if (i >= 0) {
    if (old) p.bench[i] = old;
    else p.bench.splice(i, 1);
  } else if (old) {
    p.bench.push(old);
  }
  p.active = mon;
  return { owner, zone: "active", index: 0, mon };
}

function removeAttachment(
  s: S,
  owner: PlayerId,
  from: string,
  cardText: string,
  uid?: number,
): Found | null {
  const p = s.players[owner];
  if (!p) return null;
  if (/^(hand|deck)$/i.test(from)) {
    if (/hand/i.test(from)) removeCard(handOf(s, owner), cardText);
    p.discard.push(cardText);
    return null;
  }
  const f = locate(s, owner, from, uid ?? null);
  const counted = cardText.match(/^(\d+) (.+)$/);
  const n = counted ? Number(counted[1]) : 1;
  const name = counted?.[2] ?? cardText;
  // "2 cards were discarded from X." names nothing: take the newest attachments (Energy first).
  // A revealed list usually follows and replaces this guess (build.ts).
  const generic = /^cards?$/i.test(name);
  for (let k = 0; k < n; k++) {
    if (generic) {
      const removed = f ? (f.mon.energy.pop() ?? f.mon.tools.pop()) : undefined;
      p.discard.push(removed ?? UNKNOWN_CARD);
      continue;
    }
    let removed = name;
    if (f) {
      let i = f.mon.energy.findIndex((e) => sameName(e, name));
      if (i < 0 && /energy/i.test(name)) i = f.mon.energy.length - 1;
      if (i >= 0) {
        removed = f.mon.energy.splice(i, 1)[0] ?? name;
      } else {
        const j = f.mon.tools.findIndex((x) => sameName(x, name));
        if (j >= 0) removed = f.mon.tools.splice(j, 1)[0] ?? name;
      }
    }
    p.discard.push(removed);
  }
  return f;
}

/** By uid when the classifier pinned one, else by name. */
function locate(s: S, owner: PlayerId, name: string, uid: number | null): Found | null {
  const st = s as GameState;
  return (uid !== null ? findByUid(st, owner, uid) : null) ?? findPokemon(st, owner, name);
}

/** Cards returned to the hand from the discard pile: drop one copy of each (if it's there). */
export function takeFromDiscard(s: S, owner: PlayerId, cards: readonly string[]) {
  const pile = s.players[owner]?.discard;
  if (!pile) return;
  for (const card of cards) {
    const i = pile.lastIndexOf(card);
    if (i >= 0) pile.splice(i, 1);
  }
}

/** `handEstimate` is always the tracked hand's length. */
export function syncHandEstimates(s: S) {
  for (const p of Object.values(s.players))
    if (p.handEstimate !== p.hand.length) p.handEstimate = p.hand.length;
}

export function reduce(state: GameState, action: Action): Reduced {
  const focus: Focus[] = [];
  const next = produce(state, (s) => {
    switch (action.type) {
      case "turnStart":
        s.turn = { number: action.number, player: action.player };
        // A retreat with no new Active named by the end of the turn: it just stayed Active.
        for (const p of Object.values(s.players)) p.retreating = false;
        break;
      case "openingHand": {
        const p = s.players[action.player];
        if (p) p.hand = unknownCards(action.count);
        break;
      }
      case "draw":
      case "addToHand":
        if (action.card !== null) {
          handOf(s, action.player).push(action.card);
          if (action.type === "addToHand" && action.fromDiscard)
            takeFromDiscard(s, action.player, [action.card]);
        } else handOf(s, action.player).push(...unknownCards(action.count));
        break;
      case "searchToBoard": {
        // Unnamed ("drew 2 cards and played them…"): the build step places them from the list.
        if (action.card === null) break;
        const f = place(s, action.player, action.card, action.zone);
        if (f) focus.push(at(f, "actor"));
        break;
      }
      case "stadium": {
        if (s.stadium) s.players[s.stadium.owner]?.discard.push(s.stadium.name);
        s.stadium = { name: action.card, owner: action.player };
        if (action.fromHand) removeCard(handOf(s, action.player), action.card);
        break;
      }
      case "playPokemon": {
        const f = place(s, action.player, action.card, action.zone);
        if (action.fromHand) removeCard(handOf(s, action.player), action.card);
        if (f) focus.push(at(f, "actor"));
        break;
      }
      case "playTrainer":
        s.players[action.player]?.discard.push(action.card);
        if (action.fromHand) removeCard(handOf(s, action.player), action.card);
        break;
      case "attach": {
        const f = ensure(s, action.owner, action.target, action.zone);
        if (f) {
          (/energy/i.test(action.card) ? f.mon.energy : f.mon.tools).push(action.card);
          focus.push(at(f, "actor"));
        }
        if (action.fromHand) removeCard(handOf(s, action.player), action.card);
        break;
      }
      case "evolve": {
        const f = ensure(s, action.player, action.from, action.zone);
        if (f) {
          f.mon.evolvedFrom.push(f.mon.name);
          f.mon.name = action.to;
          f.mon.conditions = [];
          focus.push(at(f, "actor"));
        }
        removeCard(handOf(s, action.player), action.to);
        break;
      }
      case "retreat": {
        // Nothing moves yet: the Pokémon stays Active (marked retreating) while the retreat cost
        // is paid, and swaps to the Bench when the log names the new Active (see promote()).
        const p = s.players[action.player];
        if (p?.active) {
          p.active.conditions = [];
          p.retreating = true;
          focus.push({ owner: action.player, zone: "active", index: 0, tone: "actor" });
        }
        break;
      }
      case "attack": {
        const a = ensure(s, action.player, action.attacker, "active");
        const target = ensure(s, action.owner, action.target, "active");
        if (target) {
          target.mon.damage += action.damage;
          focus.push(...(a ? [at(a, "actor")] : []), at(target, "hit", { amount: action.damage }));
        }
        const p = s.players[action.player];
        if (p) p.damageDealt += action.damage;
        break;
      }
      case "knockOut": {
        const f = findPokemon(s as GameState, action.owner, action.pokemon);
        const p = s.players[action.owner];
        if (f && p) {
          const mon = f.mon;
          p.discard.push(...mon.evolvedFrom, mon.name, ...mon.energy, ...mon.tools);
          if (f.zone === "active") p.active = null;
          else p.bench.splice(f.index, 1);
          focus.push(at(f, "ko", { name: mon.name }));
        }
        break;
      }
      case "ability": {
        const f = findPokemon(s as GameState, action.player, action.pokemon);
        if (f) focus.push(at(f, "actor"));
        break;
      }
      case "takePrize": {
        const p = s.players[action.player];
        if (p) p.prizesLeft = Math.max(0, p.prizesLeft - action.count);
        break;
      }
      case "detach": {
        const f = removeAttachment(s, action.owner, action.from, action.card, action.uid);
        if (f) focus.push(at(f, "actor"));
        break;
      }
      case "stadiumRemoved":
        if (s.stadium) s.players[s.stadium.owner]?.discard.push(s.stadium.name);
        s.stadium = null;
        break;
      case "discard": {
        const p = s.players[action.player];
        if (!p) break;
        if (action.card !== null) removeCard(p.hand, action.card);
        else removeCount(p.hand, action.count);
        if (action.card !== null) p.discard.push(action.card);
        else for (let k = 0; k < action.count; k++) p.discard.push(UNKNOWN_CARD);
        break;
      }
      case "handToDeck":
        if (action.cards) for (const c of action.cards) removeCard(handOf(s, action.player), c);
        else removeCount(handOf(s, action.player), action.count);
        break;
      case "switch": {
        const f = promote(s, action.owner, action.pokemon, action.uid);
        if (f) focus.push(at(f, "actor"));
        break;
      }
      case "placeCounters": {
        const f = locate(s, action.owner, action.pokemon, action.uid);
        if (f) {
          const amount = action.counters * 10;
          f.mon.damage += amount;
          if (action.condition && !f.mon.conditions.includes(action.condition))
            f.mon.conditions.push(action.condition);
          focus.push(at(f, "hit", { amount }));
        }
        break;
      }
      case "moveCounters": {
        const from = locate(s, action.from.owner, action.from.pokemon, action.from.uid);
        const to = locate(s, action.to.owner, action.to.pokemon, action.to.uid);
        const amount = action.counters * 10;
        if (from) {
          from.mon.damage = Math.max(0, from.mon.damage - amount);
          focus.push(at(from, "actor"));
        }
        if (to) {
          to.mon.damage += amount;
          focus.push(at(to, "hit", { amount }));
        }
        break;
      }
      case "condition": {
        const f = findPokemon(s as GameState, action.owner, action.pokemon);
        if (f) {
          if (!f.mon.conditions.includes(action.condition)) f.mon.conditions.push(action.condition);
          focus.push(at(f, "actor"));
        }
        break;
      }
      case "conditionRemoved": {
        const f = findPokemon(s as GameState, action.owner, action.pokemon);
        if (f) {
          f.mon.conditions = f.mon.conditions.filter((c) => c !== action.condition);
          focus.push(at(f, "actor"));
        }
        break;
      }
      case "lostZone": {
        const p = s.players[action.owner];
        if (!p) break;
        if (action.cards.length) p.lostZone.push(...action.cards);
        else for (let k = 0; k < action.count; k++) p.lostZone.push(UNKNOWN_CARD);
        break;
      }
      case "win":
        s.winner = action.player;
        break;
      case "concede":
        s.winner = Object.keys(s.players).find((p) => p !== action.player) ?? null;
        break;
      case "heal": {
        const f = findPokemon(s as GameState, action.owner, action.pokemon);
        if (f) {
          f.mon.damage = Math.max(0, f.mon.damage - action.amount);
          focus.push(at(f, "actor"));
        }
        break;
      }
      case "endTurn":
      case "useStadium":
      case "info":
      case "unknown":
        break;
      default: {
        const never: never = action;
        return never;
      }
    }
    syncHandEstimates(s);
  });
  return { state: next, focus };
}

// Orchestrates lex → players → patterns → (fold | classify → reduce) into a Replay (PRD §6.2).
import { produce } from "immer";
import { sameName } from "./board";
import { actorOf, classify, splitCards } from "./classify";
import { lex } from "./lex";
import {
  BREAKDOWN,
  buildPatterns,
  DRAWN_COUNT,
  LIST_VERB,
  SETUP,
  TURN,
  type Patterns,
} from "./patterns";
import { cardNames } from "./derived";
import { detectPlayers } from "./players";
import { withoutListed } from "./hand";
import { initialState, reduce, syncHandEstimates, takeFromDiscard } from "./reduce";
import type {
  Action,
  Focus,
  GameState,
  Line,
  ParseError,
  PlayerId,
  Replay,
  Step,
  Zone,
} from "./types";

export const NO_PLAYERS_ERROR =
  "Couldn't find two players in that text. Paste the whole log, starting from the Setup section.";
export const EMPTY_LOG_ERROR = "That log is empty.";

/** One thing a revealed-card list right after a step should do. A step can expect several. */
type Effect =
  // Replace UNKNOWN_CARD placeholders with the listed names (draws into hand, discards, Lost Zone).
  | {
      kind: "fill";
      owner: PlayerId;
      pile: "hand" | "discard" | "lostZone";
      start: number;
      n: number;
      fromDiscard?: boolean; // the listed cards also leave the discard pile
    }
  // "N cards were discarded from X." + a list: redo the step from `before` with the named cards.
  | { kind: "detachNamed"; before: GameState; owner: PlayerId; from: string; n: number }
  // Put the listed Pokémon into play ("drew 2 cards and played them to the Bench").
  | { kind: "place"; owner: PlayerId; zone: Zone; n: number }
  // The listed cards left the hand: recompute it from the hand before the step.
  | {
      kind: "handOut";
      owner: PlayerId;
      before: readonly string[];
      // Set inside an Ability: if the list is exactly that Pokémon's stack, the Pokémon itself
      // was shuffled in (Dudunsparce's Run Away Draw), not cards from the hand.
      source?: { owner: PlayerId; uid: number };
    };
/** Empty array = a list may follow but only folds (nothing to apply). null = no list expected. */
type Expectation = Effect[];

function expectationFor(action: Action, before: GameState): Expectation | null {
  const handLen = (p: PlayerId) => before.players[p]?.hand.length ?? 0;
  switch (action.type) {
    case "openingHand":
      return [{ kind: "fill", owner: action.player, pile: "hand", start: 0, n: action.count }];
    case "draw":
    case "addToHand":
      if (!action.listed) return null;
      return [
        {
          kind: "fill",
          owner: action.player,
          pile: "hand",
          start: handLen(action.player),
          n: action.count,
          ...(action.type === "addToHand" && action.fromDiscard ? { fromDiscard: true } : {}),
        },
      ];
    case "handToDeck":
      return [
        {
          kind: "handOut",
          owner: action.player,
          before: before.players[action.player]?.hand ?? [],
        },
      ];
    case "searchToBoard":
      return action.card === null
        ? [{ kind: "place", owner: action.player, zone: action.zone, n: action.count }]
        : null;
    case "discard": {
      if (action.card !== null) return null;
      const p = before.players[action.player];
      return [
        {
          kind: "fill",
          owner: action.player,
          pile: "discard",
          start: p?.discard.length ?? 0,
          n: action.count,
        },
        { kind: "handOut", owner: action.player, before: p?.hand ?? [] },
      ];
    }
    case "detach": {
      const m = action.card.match(/^(\d+) cards?$/i);
      if (!m) return null;
      const { owner, from } = action;
      return [{ kind: "detachNamed", before, owner, from, n: Number(m[1]) }];
    }
    case "lostZone": {
      if (action.cards.length) return null;
      const start = before.players[action.owner]?.lostZone.length ?? 0;
      return [{ kind: "fill", owner: action.owner, pile: "lostZone", start, n: action.count }];
    }
    default:
      return null;
  }
}

/** `owner`'s Pokémon named `name`, Active first. */
function sameNamed(state: GameState, owner: PlayerId, name: string) {
  const p = state.players[owner];
  return [p?.active, ...(p?.bench ?? [])].filter(
    (m): m is NonNullable<typeof m> => !!m && sameName(m.name, name),
  );
}

/**
 * With two or more same-named Pokémon, the uid of the one whose attachments include every listed
 * card ("2 cards were discarded from Kellbry's Mega Rayquaza ex." + "Basic Fire Energy, Basic
 * Fire Energy"). Undefined when the name is unique or nothing fits (the reducer picks by name).
 */
function holderOf(
  state: GameState,
  owner: PlayerId,
  name: string,
  cards: readonly string[],
): number | undefined {
  const mons = sameNamed(state, owner, name);
  if (mons.length < 2) return undefined;
  const fits = mons.find((m) => {
    const pool = [...m.energy, ...m.tools].map((x) => x.toLowerCase());
    return cards.every((c) => {
      const i = pool.indexOf(c.toLowerCase());
      if (i < 0) return false;
      pool.splice(i, 1);
      return true;
    });
  });
  return fits?.uid;
}

/**
 * A switch to a name two Bench Pokémon share (Boss's Orders on one of two Mega Rayquaza ex): the
 * line doesn't say which. If that Pokémon is Knocked Out before the turn ends (and before it
 * leaves the Active Spot), it was the more damaged one: same card, same HP. Otherwise undefined
 * (the reducer takes the first by name).
 */
function switchTarget(
  state: GameState,
  owner: PlayerId,
  name: string,
  rest: readonly Line[],
  re: Patterns,
): number | undefined {
  const bench = state.players[owner]?.bench.filter((m) => sameName(m.name, name)) ?? [];
  if (bench.length < 2) return undefined;
  let restated = false;
  for (const line of rest) {
    const t = line.text;
    if (TURN.test(t)) return undefined;
    const ko = t.match(re.knockOut);
    if (ko && ko[1] === owner && sameName(ko[2] ?? "", name)) {
      return bench.reduce((a, b) => (b.damage > a.damage ? b : a)).uid;
    }
    const now = t.match(re.nowActive);
    if (now && now[1] === owner && sameName(now[2] ?? "", name) && !restated) {
      restated = true; // "X is now in the Active Spot." restating this switch
      continue;
    }
    // It left the Active Spot (retreat, another switch): later lines say nothing about it.
    const moved = t.match(re.retreat) ?? t.match(re.switchedWith) ?? now;
    if (moved && moved[1] === owner) return undefined;
  }
  return undefined;
}

/** Whether `names` is exactly the cards making up that Pokémon: it, what's under it, attachments. */
function stackListed(
  state: GameState,
  source: { owner: PlayerId; uid: number },
  names: readonly string[],
): boolean {
  const p = state.players[source.owner];
  const mon = [p?.active, ...(p?.bench ?? [])].find((m) => m?.uid === source.uid);
  if (!mon) return false;
  const norm = (xs: readonly string[]) =>
    xs
      .map((x) => x.toLowerCase())
      .sort()
      .join("|");
  return norm([mon.name, ...mon.evolvedFrom, ...mon.energy, ...mon.tools]) === norm(names);
}

/** Apply a revealed list to the previous step. Returns the new state and any extra focus. */
function applyList(
  state: GameState,
  effects: Expectation,
  listText: string,
): { state: GameState; focus: Focus[] } {
  const names = splitCards(listText)
    .map((s) => s.trim())
    .filter(Boolean);
  let next = state;
  const focus: Focus[] = [];
  for (const exp of effects) {
    if (exp.kind === "fill") {
      next = produce(next, (s) => {
        const pile = s.players[exp.owner]?.[exp.pile];
        if (!pile) return;
        names.slice(0, exp.n).forEach((name, k) => {
          if (exp.start + k < pile.length) pile[exp.start + k] = name;
        });
        if (exp.fromDiscard) takeFromDiscard(s, exp.owner, names.slice(0, exp.n));
      });
    } else if (exp.kind === "detachNamed") {
      next = exp.before;
      const cards = names.slice(0, exp.n);
      // Two same-named Pokémon (two Mega Rayquaza ex): the cards came off the one holding them.
      const uid = holderOf(exp.before, exp.owner, exp.from, cards);
      for (const card of cards)
        next = reduce(next, {
          type: "detach",
          player: null,
          owner: exp.owner,
          card,
          from: exp.from,
          ...(uid !== undefined ? { uid } : {}),
        }).state;
    } else if (exp.kind === "handOut") {
      const leaving = exp.source ? stackListed(next, exp.source, names) : false;
      next = produce(next, (s) => {
        const p = s.players[exp.owner];
        if (!p) return;
        if (leaving && exp.source) {
          // The Pokémon and everything on it went into the deck; the hand didn't change.
          const q = s.players[exp.source.owner];
          if (q?.active?.uid === exp.source.uid) {
            q.active = null;
            q.retreating = false;
          } else if (q) q.bench = q.bench.filter((m) => m.uid !== exp.source?.uid);
          p.hand = [...exp.before];
        } else p.hand = withoutListed(exp.before, names);
        syncHandEstimates(s);
      });
    } else {
      for (const card of names.slice(0, exp.n)) {
        const r = reduce(next, {
          type: "searchToBoard",
          player: exp.owner,
          card,
          count: 1,
          zone: exp.zone,
        });
        next = r.state;
        focus.push(...r.focus);
      }
    }
  }
  return { state: next, focus };
}

/**
 * Real exports restate things the reducer already did: what a KO or a replaced Stadium sent to the
 * discard pile ("Basic Psychic Energy was discarded from brenfreeze's Dreepy.", "brenfreeze
 * discarded Risky Ruins.") and the new Active after a "was switched with" line. These lines fold
 * into the step as details.
 */
function restatesPrevious(
  t: string,
  re: Patterns,
  recentKOs: readonly { owner: PlayerId; name: string }[],
  prev: Step | undefined,
): boolean {
  const from = t.match(re.discardFrom) ?? t.match(re.discardFromBy);
  if (from) {
    const [owner, mon] = t.match(re.discardFrom) ? [from[2], from[3]] : [from[3], from[4]];
    if (recentKOs.some((k) => k.owner === owner && sameName(k.name, mon ?? ""))) return true;
  }
  // Boss's Orders and the like: "A's X was switched with A's Y to become the Active Pokémon." is
  // followed by "A's X is now in the Active Spot." The switch already happened; folding the
  // restatement matters when X and Y share a name (it would otherwise swap them back).
  const now = t.match(re.nowActive);
  if (
    now &&
    prev?.action.type === "switch" &&
    prev.action.owner === now[1] &&
    sameName(prev.action.pokemon, now[2] ?? "")
  )
    return true;
  const replaced = prev?.action.type === "stadium" ? prev.action.replaced : null;
  const d = replaced && t.match(re.discardNamed);
  return !!(replaced && d && d[1] === replaced.owner && sameName(d[2] ?? "", replaced.name));
}

/** The Pokémon using the Ability whose effect lines we're in, if any (the last top-level step). */
function abilitySource(steps: readonly Step[]): { owner: PlayerId; uid: number } | null {
  for (let i = steps.length - 1; i >= 0; i--) {
    const st = steps[i];
    if (!st || st.depth > 0) continue;
    if (st.action.type !== "ability") return null;
    const f = st.focus.find((x) => x.tone === "actor");
    const p = f ? st.state.players[f.owner] : undefined;
    const mon = f?.zone === "active" ? p?.active : p?.bench[f?.index ?? -1];
    return f && mon ? { owner: f.owner, uid: mon.uid } : null;
  }
  return null;
}

export function buildReplay(text: string): Replay | ParseError {
  const lines = lex(text);
  const players = detectPlayers(lines);
  if (!players) return { error: NO_PLAYERS_ERROR };

  const re = buildPatterns(players);
  let state = initialState(players);
  const steps: Step[] = [];
  const turnStarts: number[] = [];
  const unknownLines: Replay["diagnostics"]["unknownLines"] = [];
  const namedDraws = new Map<PlayerId, number>(players.map((p) => [p, 0]));
  const turnsTaken: Record<PlayerId, number> = Object.fromEntries(players.map((p) => [p, 0]));
  let expect: Expectation | null = null;
  let recentKOs: { owner: PlayerId; name: string }[] = [];

  const isList = (line: Line) =>
    !actorOf(line.text, players) &&
    !LIST_VERB.test(line.text) &&
    !TURN.test(line.text) &&
    !SETUP.test(line.text) &&
    (expect !== null || line.depth >= 2);

  for (let li = 0; li < lines.length; li++) {
    const line = lines[li]!;
    const t = line.text;
    const prev = steps.at(-1);

    // Detail lines fold into the previous step instead of creating one.
    // Fixed-form detail lines ("7 drawn cards.", damage breakdowns, shuffles) are never the
    // revealed list a step is waiting for, so check them first and leave `expect` pending.
    const detail =
      BREAKDOWN.some((r) => r.test(t)) ||
      DRAWN_COUNT.test(t) ||
      re.shuffle.test(t) ||
      restatesPrevious(t, re, recentKOs, prev);
    const list = !detail && isList(line);
    const fold = detail || list;
    if (prev && fold) {
      prev.details.push(t);
      if (list && expect) {
        const applied = applyList(state, expect, t);
        state = applied.state;
        prev.state = state;
        prev.focus = [...prev.focus, ...applied.focus];
        expect = null;
      }
      continue;
    }

    let action = classify(line, { players, re, state, turnsTaken });
    // An attack's effect discarding the Stadium in play (Landorus's Gaia Crush): "- P discarded
    // Team Rocket's Factory." under the attack line. It leaves play, not the hand.
    if (
      action.type === "discard" &&
      action.card !== null &&
      line.depth > 0 &&
      state.stadium &&
      sameName(state.stadium.name, action.card) &&
      steps.findLast((s) => s.depth === 0)?.action.type === "attack"
    )
      action = { type: "stadiumRemoved" };
    if (action.type === "switch") {
      const uid = switchTarget(state, action.owner, action.pokemon, lines.slice(li + 1), re);
      if (uid !== undefined) action = { ...action, uid };
    }
    const before = state;
    const { state: after, focus } = reduce(state, action);
    state = after;
    expect = expectationFor(action, before);
    // A hand → deck shuffle inside an Ability may be the Pokémon shuffling itself in.
    if (action.type === "handToDeck" && expect && line.depth > 0) {
      const source = abilitySource(steps);
      if (source) expect = expect.map((e) => (e.kind === "handOut" ? { ...e, source } : e));
    }
    recentKOs =
      action.type === "knockOut"
        ? [...recentKOs, { owner: action.owner, name: action.pokemon }]
        : [];

    if (action.type === "turnStart") {
      turnStarts.push(steps.length);
      if (action.player) turnsTaken[action.player] = (turnsTaken[action.player] ?? 0) + 1;
    }
    if (action.type === "unknown") unknownLines.push({ lineNo: line.lineNo, text: t });
    if (action.type === "draw" && action.card !== null && line.depth === 0)
      namedDraws.set(action.player, (namedDraws.get(action.player) ?? 0) + 1);

    steps.push({
      index: steps.length,
      lineNo: line.lineNo,
      text: t,
      depth: line.depth,
      details: [],
      action,
      focus,
      state,
    });
  }

  if (!steps.length) return { error: EMPTY_LOG_ERROR };

  return {
    players,
    logOwner: pickLogOwner(players, namedDraws),
    steps,
    turnStarts,
    cardIds: cardIdsOf(lines, cardNames(steps)),
    diagnostics: { unknownLines },
  };
}

/**
 * Card name → its TCG Live ids, from logs exported with IDs on. An id precedes the name, and names
 * have no fixed delimiter ("Lillie's Clefairy ex used…"), so each id takes the longest card name
 * the replay knows that starts right where the id was.
 */
function cardIdsOf(lines: readonly Line[], names: readonly string[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  if (!lines.some((l) => l.refs)) return out;
  const longestFirst = [...names].sort((a, b) => b.length - a.length);
  for (const line of lines) {
    for (const ref of line.refs ?? []) {
      const rest = line.text.slice(ref.at);
      const name = longestFirst.find(
        (n) => rest.startsWith(n) && !/[\p{L}\p{N}]/u.test(rest.charAt(n.length)),
      );
      if (!name) continue;
      const ids = (out[name] ??= []);
      if (!ids.includes(ref.id)) ids.push(ref.id);
    }
  }
  return out;
}

/** The exporter sees their own draws by name. Most top-level named draws wins; tie/none → second player. */
function pickLogOwner(players: [PlayerId, PlayerId], named: Map<PlayerId, number>): PlayerId {
  const [a, b] = players;
  const na = named.get(a) ?? 0;
  const nb = named.get(b) ?? 0;
  return na > nb ? a : b;
}

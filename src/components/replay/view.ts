// Pure view helpers shared by the replay components (no React). Ported from the prototype UI.
import type { Action, BestCard, PlayerId, Pokemon, Replay, Step } from "@/lib/replay";
import { UNKNOWN_CARD } from "@/lib/replay";

export type PlayerColor = "p1" | "p2";

/** Blue (p1) = goes first, red (p2) = goes second. Use as `data-c={colorOf(...)}`. */
export const colorOf = (replay: Replay, player: PlayerId | null | undefined): PlayerColor =>
  player === replay.players[0] ? "p1" : "p2";

/** [top, bottom]. The log owner sits at the bottom unless the board is flipped. */
export function sides(replay: Replay, flipped: boolean): [PlayerId, PlayerId] {
  const bottom = replay.logOwner;
  const top = replay.players.find((p) => p !== bottom) ?? replay.players[0];
  return flipped ? [bottom, top] : [top, bottom];
}

const SUFFIX = /^(.*\S)\s+(ex|EX|GX|V|VMAX|VSTAR|V-UNION|BREAK|LV\.X)$/;
/** "Charizard ex" → { base: "Charizard", suffix: "ex" } so the suffix can be styled. */
export function splitName(name: string): { base: string; suffix: string } {
  const m = name.match(SUFFIX);
  return m ? { base: m[1] ?? name, suffix: m[2] ?? "" } : { base: name, suffix: "" };
}

const ENERGY_LETTER: Record<string, string> = {
  Grass: "G",
  Fire: "R",
  Water: "W",
  Lightning: "L",
  Psychic: "P",
  Fighting: "F",
  Darkness: "D",
  Metal: "M",
  Dragon: "N",
  Fairy: "Y",
  Colorless: "C",
};
export interface EnergyPip {
  letter: string;
  /** CSS color for the pip background, e.g. "var(--e-fire)"; null = special Energy (outlined). */
  color: string | null;
  /** Use dark ink on light backgrounds (Lightning). */
  darkInk: boolean;
  title: string;
}
export function energyPip(card: string): EnergyPip {
  const m = card.match(
    /\b(Grass|Fire|Water|Lightning|Psychic|Fighting|Darkness|Metal|Dragon|Fairy|Colorless)\b/,
  );
  const type = m?.[1];
  if (/^Basic/i.test(card) && type)
    return {
      letter: ENERGY_LETTER[type] ?? "?",
      color: `var(--e-${type.toLowerCase()})`,
      darkInk: type === "Lightning" || type === "Colorless",
      title: card,
    };
  return {
    letter: (card.trim()[0] ?? "?").toUpperCase(),
    color: null,
    darkInk: false,
    title: card,
  };
}

/** Full-detail tooltip for a Pokémon tile. */
export function pokemonTooltip(mon: Pokemon): string {
  return [
    mon.name,
    mon.damage ? `${mon.damage} damage` : "",
    mon.energy.length ? `Energy: ${mon.energy.join(", ")}` : "",
    mon.tools.length ? `Tool: ${mon.tools.join(", ")}` : "",
    mon.evolvedFrom.length ? `Evolved from ${mon.evolvedFrom.join(" → ")}` : "",
    mon.conditions.join(", "),
  ]
    .filter(Boolean)
    .join(" · ");
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What a best performing card did, for the match results and the share image. */
export function bestCardLine(b: BestCard): string {
  if (b.basis === "abilities") return `Used its Ability ${b.abilities}×`;
  if (b.basis === "active") return "In the Active Spot at the end";
  return [
    b.prizes ? plural(b.prizes, "Prize card") : "",
    b.knockOuts ? plural(b.knockOuts, "KO") : "",
    `${b.damage} damage`,
  ]
    .filter(Boolean)
    .join(" · ");
}

export interface AttachedGroup {
  label: "Evolved from" | "Tool" | "Energy";
  /** Distinct cards in order, with how many of each. */
  cards: { name: string; count: number }[];
}

/**
 * The cards under and on a Pokémon, for its hover preview: the Pokémon it evolved from (bottom →
 * top), Tools, then Energy with copies counted. Empty when nothing is attached.
 */
export function attachedGroups(mon: Pokemon): AttachedGroup[] {
  const count = (cards: readonly string[]) => {
    const out: { name: string; count: number }[] = [];
    for (const name of cards) {
      const hit = out.find((c) => c.name === name);
      if (hit) hit.count++;
      else out.push({ name, count: 1 });
    }
    return out;
  };
  const groups: AttachedGroup[] = [
    { label: "Evolved from", cards: mon.evolvedFrom.map((name) => ({ name, count: 1 })) },
    { label: "Tool", cards: count(mon.tools) },
    { label: "Energy", cards: count(mon.energy) },
  ];
  return groups.filter((g) => g.cards.length > 0);
}

export type StepTag = "ATK" | "KO" | "PRIZE" | "EVO" | "STATUS" | "WIN";
export function stepTag(action: Action): StepTag | null {
  switch (action.type) {
    case "attack":
      return "ATK";
    case "knockOut":
      return "KO";
    case "takePrize":
      return "PRIZE";
    case "evolve":
      return "EVO";
    case "condition":
    case "conditionRemoved":
      return "STATUS";
    case "win":
    case "concede":
      return "WIN";
    default:
      return null;
  }
}

/** Playback delay before leaving a step, at 1× (PRD §7.4). */
export function stepDelayMs(action: Action, speed: number): number {
  const base =
    action.type === "turnStart"
      ? 1200
      : action.type === "attack" ||
          action.type === "knockOut" ||
          action.type === "win" ||
          action.type === "concede"
        ? 1500
        : 700;
  return base / speed;
}

/** "Turn 3" / "Setup" for the step's game state. */
export function turnLabel(step: Step): string {
  return step.state.turn.player ? `Turn ${step.state.turn.number}` : "Setup";
}

/** Rail caption. Turn headers get a sentence; everything else shows the log line. */
export function captionFor(step: Step): string {
  if (step.action.type === "turnStart") {
    const { player, number } = step.action;
    return player
      ? `${player}'s turn ${number} begins.`
      : "Players draw opening hands and place their first Pokémon.";
  }
  return step.text;
}

export interface TurnSegment {
  start: number; // first step index (inclusive)
  end: number; // exclusive
  player: PlayerId | null; // null = Setup / before the first header
  label: string; // "T3" or "Setup"
  title: string; // "Turn 3 · Alice"
}
/** One segment per turn for the timeline strip, covering every step exactly once. */
export function turnSegments(replay: Replay): TurnSegment[] {
  const n = replay.steps.length;
  const starts = [...replay.turnStarts];
  if (starts[0] !== 0) starts.unshift(0);
  return starts.map((start, k) => {
    const end = starts[k + 1] ?? n;
    const a = replay.steps[start]?.action;
    const isTurn = a?.type === "turnStart" && a.player !== null;
    return {
      start,
      end,
      player: isTurn ? a.player : null,
      label: isTurn ? `T${a.number}` : "Setup",
      title: isTurn ? `Turn ${a.number} · ${a.player}` : "Setup",
    };
  });
}

/** Step indexes of knockouts, for red tick marks on the timeline. */
export const koSteps = (replay: Replay): number[] =>
  replay.steps.filter((s) => s.action.type === "knockOut").map((s) => s.index);

export interface PileEntry {
  name: string;
  count: number;
  unknown: boolean; // UNKNOWN_CARD placeholder: label as "Card not named in log"
}
/** Group a pile (oldest → newest) into entries with ×count, most recent first. */
export function groupPile(cards: readonly string[]): PileEntry[] {
  const counts = new Map<string, number>();
  for (let k = cards.length - 1; k >= 0; k--) {
    const c = cards[k] ?? "";
    counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  return [...counts].map(([name, count]) => ({ name, count, unknown: name === UNKNOWN_CARD }));
}

/** Split text into plain and player-name parts so names can be colored. Longest names first. */
export function splitPlayerNames(
  text: string,
  players: readonly PlayerId[],
): { text: string; player: PlayerId | null }[] {
  const sorted = [...players].sort((a, b) => b.length - a.length);
  const esc = sorted.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!esc.length) return [{ text, player: null }];
  const re = new RegExp(`(${esc.join("|")})`, "g");
  return text
    .split(re)
    .filter((part) => part !== "")
    .map((part) => ({ text: part, player: players.includes(part) ? part : null }));
}

export type PileCategory = "Pokemon" | "Trainer" | "Energy";

const pokemonNameCache = new WeakMap<Replay, Set<string>>();
/** Every name that ever appears on the board as a Pokémon, or as an evolvedFrom entry. */
function boardPokemonNames(replay: Replay): Set<string> {
  let set = pokemonNameCache.get(replay);
  if (set) return set;
  set = new Set<string>();
  const add = (p: Pokemon | null) => {
    if (!p) return;
    set.add(p.name);
    p.evolvedFrom.forEach((n) => set.add(n));
  };
  for (const step of replay.steps) {
    for (const P of Object.values(step.state.players)) {
      add(P.active);
      P.bench.forEach(add);
    }
  }
  pokemonNameCache.set(replay, set);
  return set;
}

/** Image category when known; otherwise: "Energy" in the name, seen on the board as a Pokémon, else Trainer. */
export function cardCategory(
  name: string,
  replay: Replay,
  image?: { category: PileCategory | null } | null,
): PileCategory {
  if (image?.category) return image.category;
  if (/Energy/i.test(name)) return "Energy";
  if (boardPokemonNames(replay).has(name)) return "Pokemon";
  return "Trainer";
}

/**
 * The top-level step that `index` belongs to: itself at depth 0, otherwise the nearest earlier
 * depth-0 step (sub-lines like "- Alice drew 2 cards." belong to the Trainer or Ability above).
 */
export function parentStep(replay: Replay, index: number): Step | null {
  for (let i = index; i >= 0; i--) {
    const s = replay.steps[i];
    if (s && s.depth === 0) return s;
  }
  return null;
}

/** The Trainer card on the table at this step: played on this line or on the line it belongs to. */
export function playedTrainer(
  replay: Replay,
  index: number,
): { player: PlayerId; card: string; step: number } | null {
  const parent = parentStep(replay, index);
  if (parent?.action.type !== "playTrainer") return null;
  return { player: parent.action.player, card: parent.action.card, step: parent.index };
}

/**
 * The Pokémon using an Ability at this step (on this line or the line it belongs to), identified
 * by uid so it can be found on the board even after its effect lines move things around.
 */
export function usedAbility(
  replay: Replay,
  index: number,
): { owner: PlayerId; uid: number; ability: string } | null {
  const parent = parentStep(replay, index);
  if (parent?.action.type !== "ability") return null;
  const f = parent.focus.find((x) => x.tone === "actor");
  if (!f) return null;
  const p = parent.state.players[f.owner];
  const mon = f.zone === "active" ? p?.active : p?.bench[f.index];
  return mon ? { owner: f.owner, uid: mon.uid, ability: parent.action.ability } : null;
}

/**
 * A coin flip on this line, with its result when the log states or implies it:
 * "flipped a coin and it landed on heads", or the opening "Bob won the coin toss" after
 * "Alice chose heads" (Alice called heads, so Bob winning means tails).
 */
export function coinFlip(
  replay: Replay,
  index: number,
): { result: "heads" | "tails" | null } | null {
  const t = replay.steps[index]?.text ?? "";
  if (!/\bcoin\b/i.test(t)) return null;
  const landed = t.match(/landed on (heads|tails)/i)?.[1]?.toLowerCase();
  if (landed) return { result: landed as "heads" | "tails" };
  const winner = t.match(/^(.+?) won the coin toss/)?.[1];
  if (winner) {
    for (let i = index - 1; i >= 0; i--) {
      const call = replay.steps[i]?.text.match(/^(.+?) chose (heads|tails)/);
      if (!call) continue;
      const called = call[2]!.toLowerCase() as "heads" | "tails";
      const other = called === "heads" ? "tails" : "heads";
      return { result: call[1] === winner ? called : other };
    }
  }
  return { result: null }; // a call ("chose heads") or a toss with no stated result
}

/** A card an action picked: drawn, discarded, or attached from the deck. `name` null = not revealed. */
export interface SelectedCard {
  name: string | null;
  kind: "drew" | "discarded" | "attached";
  step: number;
  to?: string; // attached: the Pokémon it went onto
}

/** Multiset difference: entries of `after` not accounted for in `before`. */
function added(before: readonly string[], after: readonly string[]): string[] {
  const left = new Map<string, number>();
  for (const c of before) left.set(c, (left.get(c) ?? 0) + 1);
  const out: string[] = [];
  for (const c of after) {
    const n = left.get(c) ?? 0;
    if (n > 0) left.set(c, n - 1);
    else out.push(c);
  }
  return out;
}

/**
 * The cards picked so far by the Trainer or Ability that `index` belongs to: what its effect lines
 * drew into the hand or sent to the discard pile, up to and including `index`, oldest first.
 * Read from the snapshots, so revealed lists ("drew 2 cards • A, B") are included. Capped at 8.
 */
export function selectedCards(
  replay: Replay,
  index: number,
): {
  anchor: { kind: "trainer"; player: PlayerId } | { kind: "ability"; owner: PlayerId; uid: number };
  cards: SelectedCard[];
} | null {
  const parent = parentStep(replay, index);
  if (!parent) return null;
  let anchor:
    | { kind: "trainer"; player: PlayerId }
    | { kind: "ability"; owner: PlayerId; uid: number }
    | null = null;
  if (parent.action.type === "playTrainer")
    anchor = { kind: "trainer", player: parent.action.player };
  else if (parent.action.type === "ability") {
    const a = usedAbility(replay, parent.index);
    if (a) anchor = { kind: "ability", owner: a.owner, uid: a.uid };
  }
  if (!anchor) return null;
  const who = anchor.kind === "trainer" ? anchor.player : anchor.owner;
  const cards: SelectedCard[] = [];
  for (let i = parent.index + 1; i <= index; i++) {
    const before = replay.steps[i - 1]?.state.players[who];
    const after = replay.steps[i]?.state.players[who];
    if (!before || !after) continue;
    for (const c of added(before.hand, after.hand))
      cards.push({ name: c === UNKNOWN_CARD ? null : c, kind: "drew", step: i });
    for (const c of added(before.discard, after.discard))
      cards.push({ name: c === UNKNOWN_CARD ? null : c, kind: "discarded", step: i });
    // Searched straight onto a Pokémon (Crispin, X-Boot): it never passes through the hand.
    const act = replay.steps[i]?.action;
    if (act?.type === "attach" && !act.fromHand)
      cards.push({ name: act.card, kind: "attached", step: i, to: act.target });
  }
  return { anchor, cards: cards.slice(-8) };
}

/**
 * Pokémon that have used an Ability so far this turn (Abilities are usually once per turn), keyed
 * by uid. `current` = the Ability is being used on this step or its effect lines. Clears when the
 * next turn starts.
 */
export function abilitiesThisTurn(
  replay: Replay,
  index: number,
): Map<number, { owner: PlayerId; ability: string; current: boolean }> {
  const out = new Map<number, { owner: PlayerId; ability: string; current: boolean }>();
  let start = 0;
  for (let i = index; i >= 0; i--) {
    if (replay.steps[i]?.action.type === "turnStart") {
      start = i;
      break;
    }
  }
  const parent = parentStep(replay, index);
  for (let i = start; i <= index; i++) {
    if (replay.steps[i]?.action.type !== "ability") continue;
    const a = usedAbility(replay, i);
    if (a) out.set(a.uid, { owner: a.owner, ability: a.ability, current: parent?.index === i });
  }
  return out;
}

/** Whole-number percent: "0%" to "100%". Never rounds a real chance to 0% or 100%. */
export function pct(p: number): string {
  const r = Math.round(p * 100);
  if (r <= 0 && p > 0) return "<1%";
  if (r >= 100 && p < 1) return ">99%";
  return `${Math.min(100, Math.max(0, r))}%`;
}

/** Hand-chance cell of the opponent read: a range, "≥ min", or "—" without unnamed hand cards. */
export function handChanceLabel(
  c: { handChanceMin: number; handChanceMax: number | null },
  handUnknown: number,
): string {
  if (handUnknown <= 0) return "—";
  if (c.handChanceMax === null) return `≥ ${pct(c.handChanceMin)}`;
  const lo = pct(c.handChanceMin);
  const hi = pct(c.handChanceMax);
  return lo === hi ? lo : `${lo}–${hi}`;
}

/** "2–3 hidden", "2 hidden" or "≥ 2 hidden" (no copy limit). */
export function hiddenLabel(c: { hiddenMin: number; hiddenMax: number | null }): string {
  if (c.hiddenMax === null) return `≥ ${c.hiddenMin} hidden`;
  return c.hiddenMax === c.hiddenMin
    ? `${c.hiddenMin} hidden`
    : `${c.hiddenMin}–${c.hiddenMax} hidden`;
}

/** How many turns `player` has started up to `index` (0 during setup). */
export function turnCount(replay: Replay, index: number, player: PlayerId): number {
  let n = 0;
  for (const t of replay.turnStarts) {
    if (t > index) break;
    const a = replay.steps[t]?.action;
    if (a?.type === "turnStart" && a.player === player) n++;
  }
  return n;
}

/** Once-per-turn actions `player` has taken in the current turn, up to `index`. */
export interface TurnStatus {
  /** It's this player's turn (otherwise every flag is false). */
  onTurn: boolean;
  /** Trainer cards played from the hand this turn; the UI flags the Supporter among them. */
  trainers: string[];
  /** Energy attached from the hand (the once-per-turn attachment, not Ability/Trainer effects). */
  energy: boolean;
  retreat: boolean;
  stadium: boolean;
}

export function turnStatus(replay: Replay, index: number, player: PlayerId): TurnStatus {
  const out: TurnStatus = {
    onTurn: false,
    trainers: [],
    energy: false,
    retreat: false,
    stadium: false,
  };
  const step = replay.steps[index];
  if (!step || step.state.turn.player !== player) return out;
  out.onTurn = true;
  for (let i = index; i >= 0; i--) {
    const s = replay.steps[i];
    if (!s) break;
    const a = s.action;
    if (a.type === "turnStart") break;
    if (a.type === "playTrainer" && a.player === player && a.fromHand) out.trainers.unshift(a.card);
    else if (a.type === "attach" && a.player === player && a.fromHand && /Energy/i.test(a.card))
      out.energy = true;
    else if (a.type === "retreat" && a.player === player) out.retreat = true;
    else if (a.type === "stadium" && a.player === player) out.stadium = true;
  }
  return out;
}

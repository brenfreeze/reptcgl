// Attack effects that last into a later turn ("During your opponent's next turn, they can't play
// any Item cards from their hand."). The log names the attack only; the text comes from the card's
// printing on TCGdex (CardImage.attacks), so this is pure and takes a lookup. No React.
import type { PlayerId, Replay } from "@/lib/replay";

export interface NextTurnEffect {
  /** Stable per attack and sentence (React key). */
  key: string;
  /** The player whose side it's shown on: the one it applies to. */
  affected: PlayerId;
  /** The attacking player. */
  by: PlayerId;
  attacker: string;
  attack: string;
  /** The sentence, reworded for the board (Pokémon named, "during … next turn" dropped). */
  text: string;
  /** The effect text as printed. */
  printed: string;
}

/** An attack's effect text, from the attacker's printing; null/undefined when unknown. */
export type EffectLookup = (pokemon: string, attack: string) => string | null | undefined;

const NEXT_TURN = /during your (opponent['’]s )?next turn/i;

/** Attack steps that could still have an effect running at `index` (this turn and the two before). */
function candidates(replay: Replay, index: number): number[] {
  let k = -1;
  for (let i = 0; i < replay.turnStarts.length; i++) {
    if ((replay.turnStarts[i] ?? Infinity) <= index) k = i;
  }
  const from = k >= 2 ? (replay.turnStarts[k - 2] ?? 0) : 0;
  const out: number[] = [];
  for (let i = from; i <= index && i < replay.steps.length; i++) {
    if (replay.steps[i]?.action.type === "attack") out.push(i);
  }
  return out;
}

/** The Pokémon whose attacks may have one: look these up before calling nextTurnEffects. */
export function recentAttackers(replay: Replay, index: number): string[] {
  const names = new Set<string>();
  for (const i of candidates(replay, index)) {
    const a = replay.steps[i]?.action;
    if (a?.type === "attack") names.add(a.attacker);
  }
  return [...names].sort();
}

const turnStartsBetween = (replay: Replay, after: number, upTo: number) =>
  replay.turnStarts.filter((t) => t > after && t <= upTo).length;

/** The attack line's own text: its details and the sub-lines under it (coin flips are steps). */
function attackLines(replay: Replay, i: number): string {
  const step = replay.steps[i];
  if (!step) return "";
  const out = [...step.details];
  for (let k = i + 1; k < replay.steps.length; k++) {
    const sub = replay.steps[k];
    if (!sub || sub.depth === 0) break;
    out.push(sub.text, ...sub.details);
  }
  return out.join("\n");
}

/** Coin-flip effects ("If heads, during …") only when the flip went that way. */
function flipAllows(sentence: string, lines: string): boolean {
  const want = /\bif (heads|tails)\b/i.exec(sentence)?.[1]?.toLowerCase();
  if (!want) return true;
  const flips = lines.match(/landed on (heads|tails)/gi) ?? [];
  if (flips.length === 0) return true; // the log didn't say: assume it applied
  return flips.some((f) => f.toLowerCase().endsWith(want));
}

function capitalize(s: string): string {
  return s ? s[0]!.toUpperCase() + s.slice(1) : s;
}

/** The sentence for the board: who it is, without "during your (opponent's) next turn". */
export function rewordEffect(sentence: string, attacker: string, defender: string | null): string {
  let t = sentence
    .replace(/^if (heads|tails),\s*/i, "")
    .replace(/,?\s*during your (opponent['’]s )?next turn,?\s*/i, " ")
    .trim();
  if (defender) t = t.replace(/the Defending Pokémon/gi, defender);
  t = t.replace(/this Pokémon/gi, attacker);
  return capitalize(t.replace(/\s+([.,])/g, "$1").replace(/\s{2,}/g, " "));
}

/**
 * Effects of earlier attacks that still apply at step `index`, each on the side of the player it
 * applies to:
 * - "during your opponent's next turn": until that turn ends. On the opponent's side ("they can't
 *   play Items", "the Defending Pokémon can't attack"), or the attacker's own side when it's about
 *   the attacker ("prevent all damage done to this Pokémon").
 * - "during your next turn": the attacker's side, until the end of their next turn.
 * An effect on "this Pokémon" or "the Defending Pokémon" ends when that Pokémon leaves the Active
 * Spot (retreat, switch, Knock Out).
 */
export function nextTurnEffects(
  replay: Replay,
  index: number,
  effectOf: EffectLookup,
): NextTurnEffect[] {
  const now = replay.steps[index]?.state;
  if (!now) return [];
  const out: NextTurnEffect[] = [];
  for (const i of candidates(replay, index)) {
    const step = replay.steps[i];
    const a = step?.action;
    if (!step || a?.type !== "attack") continue;
    const printed = effectOf(a.attacker, a.attack);
    if (!printed || !NEXT_TURN.test(printed)) continue;
    const sentences = printed.split(/(?<=\.)\s+/);
    sentences.forEach((sentence, n) => {
      const m = NEXT_TURN.exec(sentence);
      if (!m || !flipAllows(sentence, attackLines(replay, i))) return;
      const opponentsTurn = !!m[1];
      const passed = turnStartsBetween(replay, i, index);
      if (passed > (opponentsTurn ? 1 : 2)) return;

      const defending = /Defending Pokémon/i.test(sentence);
      const self = !defending && /this Pokémon/i.test(sentence);
      const affected = !opponentsTurn || self ? a.player : a.owner;
      // The Pokémon it's tied to, as it stood when the attack hit.
      const then = step.state.players;
      const bound = defending
        ? { owner: a.owner, uid: then[a.owner]?.active?.uid }
        : self
          ? { owner: a.player, uid: then[a.player]?.active?.uid }
          : null;
      if (
        bound &&
        (bound.uid === undefined || now.players[bound.owner]?.active?.uid !== bound.uid)
      ) {
        return;
      }
      out.push({
        key: `${i}-${n}`,
        affected,
        by: a.player,
        attacker: a.attacker,
        attack: a.attack,
        text: rewordEffect(sentence, a.attacker, defending ? a.target : null),
        printed: sentence,
      });
    });
  }
  return out;
}

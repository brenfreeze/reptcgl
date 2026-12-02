import type { Line, PlayerId } from "./types";

const DREW = /^(.+?) drew \d+ cards for the opening hand/;
const WON_TOSS = /^(.+?) won the coin toss/;
const DECIDED = /^(.+?) decided to go (first|second)/;
// "Turn # 3 - Alice's Turn" (older exports) or just "Alice's Turn" (current TCG Live).
const TURN_HEADER = /^(?:Turn # \d+ - )?(.+?)'s Turn\.?$/;
const CHOSE = /^(.+?) chose (?:heads|tails)/;

/**
 * Determines [goesFirst, goesSecond] from the lexed battle log lines.
 * Returns null if fewer than two distinct player names are found.
 */
export function detectPlayers(lines: Line[]): [PlayerId, PlayerId] | null {
  const names: string[] = [];
  const add = (raw: string | undefined): void => {
    const n = raw?.trim();
    if (n && !names.includes(n)) names.push(n);
  };

  let first: string | null = null;
  let second: string | null = null;

  for (const { text: t } of lines) {
    let m: RegExpMatchArray | null;
    if ((m = t.match(DREW))) {
      add(m[1]);
    } else if ((m = t.match(WON_TOSS))) {
      add(m[1]);
    } else if ((m = t.match(DECIDED))) {
      const who = m[1]?.trim() ?? null;
      add(who ?? undefined);
      if (m[2] === "first") first = who;
      else second = who;
    } else if ((m = t.match(TURN_HEADER))) {
      add(m[1]);
    } else if ((m = t.match(CHOSE))) {
      add(m[1]);
    }
  }

  const a = names[0];
  const b = names[1];
  if (a === undefined || b === undefined) return null;

  const other = (p: string): string => (p === a ? b : a);
  let players: [PlayerId, PlayerId] = [a, b];

  if (first && (first === a || first === b)) {
    players = [first, other(first)];
  } else if (second && (second === a || second === b)) {
    players = [other(second), second];
  } else {
    const turnLine = lines.find((l) => TURN_HEADER.test(l.text));
    const m = turnLine?.text.match(TURN_HEADER);
    const turnPlayer = m?.[1];
    if (turnPlayer !== undefined && (turnPlayer === a || turnPlayer === b)) {
      players = [turnPlayer, other(turnPlayer)];
    }
  }
  return players;
}

import { expect } from "vitest";
import { isParseError, parseReplay } from "@/lib/replay";
import type { PlayerId, PlayerState, Pokemon, Replay, Step } from "@/lib/replay/types";

export const A = "Alice";
export const B = "Bob";

export const HEADER = [
  "Setup",
  "Alice won the coin toss.",
  "Alice decided to go first.",
  "Alice drew 7 cards for the opening hand.",
  "Bob drew 7 cards for the opening hand.",
];
/** 1-based line number of the first body line after HEADER. */
export const FIRST_BODY_LINE = HEADER.length + 1;

/** Unwrap a possibly-undefined value (noUncheckedIndexedAccess friendly, no `!`). */
export function must<T>(value: T | undefined | null, what = "value"): T {
  if (value === undefined || value === null) throw new Error(`Expected ${what} to be defined`);
  return value;
}

/** Parse a body (string or lines) after the fixed Alice/Bob header. */
export function parse(body: string | string[] = ""): Replay {
  const lines = typeof body === "string" ? (body === "" ? [] : body.split("\n")) : body;
  return parseText([...HEADER, ...lines].join("\n"));
}

export function parseText(text: string): Replay {
  const result = parseReplay(text);
  expect(isParseError(result), isParseError(result) ? result.error : "").toBe(false);
  if (isParseError(result)) throw new Error(result.error);
  return result;
}

export const last = (replay: Replay): Step => must(replay.steps.at(-1), "last step");

export const side = (step: Step, player: PlayerId): PlayerState =>
  must(step.state.players[player], `player ${player}`);

export const active = (step: Step, player: PlayerId): Pokemon =>
  must(side(step, player).active, `${player} active`);

export const bench = (step: Step, player: PlayerId, i: number): Pokemon =>
  must(side(step, player).bench[i], `${player} bench[${i}]`);

export const benchNames = (step: Step, player: PlayerId): string[] =>
  side(step, player).bench.map((p) => p.name);

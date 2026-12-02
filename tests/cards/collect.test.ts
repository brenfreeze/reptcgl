import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { collectCardHints, collectCardNames } from "@/lib/cards/collect";
import { isParseError, parseReplay, UNKNOWN_CARD } from "@/lib/replay";

describe("collectCardNames", () => {
  const parsed = parseReplay(
    readFileSync(join(__dirname, "../fixtures/sample-battle.txt"), "utf8"),
  );
  if (isParseError(parsed)) throw new Error(parsed.error);
  const names = collectCardNames(parsed);

  it("finds board, energy, tool, stadium and trainer names", () => {
    for (const n of [
      "Charizard ex",
      "Charmander",
      "Basic Fire Energy",
      "Defiance Band",
      "Levincia",
      "Nest Ball",
    ]) {
      expect(names).toContain(n);
    }
  });

  it("excludes the placeholder, is distinct and sorted", () => {
    expect(names).not.toContain(UNKNOWN_CARD);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toEqual([...names].sort());
  });
});

describe("collectCardHints", () => {
  it("maps each Pokémon to the attacks and Abilities it uses in the log", () => {
    const r = parseReplay(readFileSync(join(__dirname, "../fixtures/real-001.txt"), "utf8"));
    if (isParseError(r)) throw new Error(r.error);
    const hints = collectCardHints(r);
    expect(hints["Dragapult ex"]).toEqual(["Jet Headbutt", "Phantom Dive"]);
    expect(hints["Meowth ex"]).toEqual(["Last-Ditch Catch"]);
    expect(hints["Mega Lucario ex"]).toEqual(["Aura Jab", "Mega Brave"]);
    // "brenfreeze played Dudunsparce." is an Ability with no name: no hint.
    expect(hints["Dudunsparce"]).toBeUndefined();
  });
});

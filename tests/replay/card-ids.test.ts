import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { lex, stripCardRefs } from "@/lib/replay/lex";
import { last, parse, parseText, side } from "./helpers";

const fixture = (f: string) => readFileSync(join(__dirname, "../fixtures", f), "utf8");
const WITH_IDS = fixture("real-002.txt");
const ID = /\(([a-z0-9]+(?:-[a-z0-9]+)*(?:_[a-z0-9]+)+)\)\s+/gi;

describe("card ids (TCG Live export with IDs on)", () => {
  it("lex strips ids and records where each name starts", () => {
    const [line] = lex(
      "brenfreeze attached (mee_5) Basic Psychic Energy to (sv9_56) Lillie's Clefairy ex.",
    );
    expect(line!.text).toBe("brenfreeze attached Basic Psychic Energy to Lillie's Clefairy ex.");
    expect(line!.refs).toEqual([
      { id: "mee_5", at: "brenfreeze attached ".length },
      { id: "sv9_56", at: "brenfreeze attached Basic Psychic Energy to ".length },
    ]);
  });

  it("leaves lines without ids alone", () => {
    expect(stripCardRefs("Alice (the champ) drew a card.")).toEqual({
      text: "Alice (the champ) drew a card.",
      refs: [],
    });
    expect(lex("Alice drew a card.")[0]).not.toHaveProperty("refs");
  });

  it("parses exactly like the same log without ids", () => {
    const a = parseText(WITH_IDS);
    const b = parseText(WITH_IDS.replace(ID, ""));
    expect(a.steps.map((s) => s.text)).toEqual(b.steps.map((s) => s.text));
    expect(a.steps.map((s) => s.details)).toEqual(b.steps.map((s) => s.details));
    expect(a.steps.map((s) => s.state)).toEqual(b.steps.map((s) => s.state));
    expect(a.diagnostics.unknownLines).toEqual([]);
    expect(b.cardIds).toEqual({});
  });

  it("maps each card name to its ids, first seen first", () => {
    const { cardIds } = parseText(WITH_IDS);
    expect(cardIds["Lillie's Clefairy ex"]).toEqual(["sv9_56"]);
    expect(cardIds["Steven's Metagross ex"]).toEqual(["sv10_145"]);
    expect(cardIds["Basic Lightning Energy"]).toEqual(["mee_4"]);
    expect(cardIds["Brave Bangle"]).toEqual(["rsv10-5_80"]);
    // Two printings of the same card in one game.
    expect(cardIds["Prism Energy"]).toEqual(["zsv10-5_86", "me2-5_216"]);
    expect(cardIds["Poké Pad"]).toEqual(["me5-5_126", "me3_113"]);
    // Every id in the log landed on some name.
    const all = new Set([...WITH_IDS.matchAll(ID)].map((m) => m[1]!.toLowerCase()));
    expect(new Set(Object.values(cardIds).flat())).toEqual(all);
  });

  it("the battle log text shows no ids", () => {
    const r = parseText(WITH_IDS);
    for (const s of r.steps) {
      expect(s.text).not.toMatch(ID);
      for (const d of s.details) expect(d).not.toMatch(ID);
    }
  });

  it("ends with brenfreeze taking every Prize card", () => {
    const s = parseText(WITH_IDS).steps.at(-1)!;
    expect(s.action).toEqual({ type: "win", player: "brenfreeze" });
    expect(s.state.players["brenfreeze"]!.prizesLeft).toBe(0);
    expect(s.state.players["asandy0"]!.prizesLeft).toBe(3);
  });
});

describe("moved <card> to their hand (Night Stretcher with IDs on)", () => {
  it("takes the named card from the discard pile into the hand", () => {
    const r = parse([
      "Alice played Pikachu to the Active Spot.",
      "Alice discarded Eevee.",
      "Alice played Night Stretcher.",
      "- Alice moved Alice's Eevee to their hand.",
    ]);
    const s = last(r);
    expect(r.diagnostics.unknownLines).toEqual([]);
    expect(side(s, "Alice").hand).toContain("Eevee");
    expect(side(s, "Alice").discard).toEqual(["Night Stretcher"]);
  });

  it("real-002: Tornadus goes from the discard pile to the hand", () => {
    const r = parseText(WITH_IDS);
    const i = r.steps.findIndex(
      (s) => s.text === "brenfreeze moved brenfreeze's Tornadus to their hand.",
    );
    const before = r.steps[i - 1]!.state.players["brenfreeze"]!;
    const after = r.steps[i]!.state.players["brenfreeze"]!;
    const count = (xs: readonly string[]) => xs.filter((x) => x === "Tornadus").length;
    expect(count(after.hand)).toBe(count(before.hand) + 1);
    expect(count(after.discard)).toBe(count(before.discard) - 1);
  });
});

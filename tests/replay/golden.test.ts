import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Replay } from "@/lib/replay/types";
import { active, bench, last, must, parseText, side } from "./helpers";

const text = readFileSync(join(__dirname, "../fixtures/sample-battle.txt"), "utf8");
const T = "TidePool88";
const R = "Rowan_K";

describe("golden: sample-battle.txt", () => {
  const replay: Replay = parseText(text);
  const fin = last(replay);

  it("player order, owner, winner, diagnostics", () => {
    expect(replay.players).toEqual([T, R]);
    expect(replay.logOwner).toBe(R);
    expect(fin.state.winner).toBe(R);
    expect(replay.diagnostics.unknownLines).toEqual([]);
  });

  it("has 9 turn starts (Setup + 8 turns)", () => {
    expect(replay.turnStarts).toHaveLength(9);
    expect(must(replay.steps[must(replay.turnStarts[0])]).action).toMatchObject({
      type: "turnStart",
      number: 0,
    });
  });

  it("prizes and damage dealt", () => {
    expect(side(fin, T).prizesLeft).toBe(4);
    expect(side(fin, R).prizesLeft).toBe(0);
    expect(side(fin, T).damageDealt).toBe(300);
    expect(side(fin, R).damageDealt).toBe(750);
  });

  it("TidePool88 board", () => {
    const p = side(fin, T);
    expect(p.active).toBeNull();
    expect(p.bench.map((m) => [m.name, m.energy.length])).toEqual([
      ["Raikou V", 3],
      ["Iron Hands ex", 0],
    ]);
  });

  it("Rowan_K board", () => {
    const a = active(fin, R);
    expect(a.name).toBe("Charizard ex");
    expect(a.damage).toBe(180);
    expect(a.energy).toEqual(["Basic Fire Energy", "Basic Fire Energy", "Basic Fire Energy"]);
    expect(a.tools).toEqual(["Defiance Band"]);
    expect(a.evolvedFrom).toEqual(["Charmander"]);
    const p = side(fin, R);
    expect(p.bench.map((m) => [m.name, m.energy.length])).toEqual([
      ["Charmander", 2],
      ["Pidgeot ex", 0],
    ]);
  });

  it("discard counts", () => {
    expect(side(fin, T).discard).toHaveLength(18);
    expect(side(fin, R).discard).toHaveLength(9);
  });

  it("stadium", () => {
    expect(fin.state.stadium).toEqual({ name: "Levincia", owner: T });
  });

  it("the Charizard attack carries its damage breakdown", () => {
    const s = must(
      replay.steps.find(
        (x) =>
          x.action.type === "attack" &&
          x.action.attack === "Burning Darkness" &&
          x.action.damage === 270,
      ),
    );
    expect(s.details.join("\n")).toContain("Defiance Band: +30 damage");
  });

  it("every step's index equals its position and lineNo strictly increases", () => {
    let prev = 0;
    replay.steps.forEach((s, i) => {
      expect(s.index).toBe(i);
      expect(s.lineNo).toBeGreaterThan(prev);
      prev = s.lineNo;
    });
  });

  it("uids are stable: final Charizard ex is the Turn 1 Active Charmander", () => {
    const header = must(
      replay.steps.find((s) => s.action.type === "turnStart" && s.text.includes(`# 1 - ${R}`)),
    );
    const charmander = active(header, R);
    expect(charmander.name).toBe("Charmander");
    expect(active(fin, R).uid).toBe(charmander.uid);
    // the benched Charmander played later is a different Pokémon
    expect(bench(fin, R, 0).uid).not.toBe(charmander.uid);
  });

  it("uids are unique across a snapshot", () => {
    for (const s of replay.steps) {
      const uids = [T, R].flatMap((p) => {
        const ps = side(s, p);
        return [...(ps.active ? [ps.active] : []), ...ps.bench].map((m) => m.uid);
      });
      expect(new Set(uids).size).toBe(uids.length);
    }
  });
});

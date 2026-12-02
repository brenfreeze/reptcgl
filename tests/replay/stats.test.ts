import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { gameStats } from "@/lib/replay";
import { parse, parseText } from "./helpers";

const fixture = (name: string) => parseText(readFileSync(`tests/fixtures/${name}.txt`, "utf8"));

describe("gameStats: sample-battle", () => {
  const replay = fixture("sample-battle");
  const g = gameStats(replay);
  const [tide, rowan] = g.players;

  it("matches the PRD final state", () => {
    expect(g.winner).toBe("Rowan_K");
    expect(g.winReason).toBe("prizes");
    expect(g.totalTurns).toBe(8);
    expect(g.steps).toBe(replay.steps.length);
    expect(tide?.player).toBe("TidePool88");
    expect(tide?.damageDealt).toBe(300);
    expect(rowan?.damageDealt).toBe(750);
    expect(tide?.prizesTaken).toBe(2);
    expect(rowan?.prizesTaken).toBe(6);
  });

  it("counts attacks, knock outs and hits (3 + 3 attack lines, 4 KO lines)", () => {
    expect([tide?.attacks, rowan?.attacks]).toEqual([3, 3]);
    expect([tide?.knockOuts, rowan?.knockOuts]).toEqual([1, 3]);
    expect(tide?.biggestHit).toEqual({
      amount: 120,
      attack: "Amp You Very Much",
      pokemon: "Iron Hands ex",
    });
    expect(rowan?.biggestHit?.amount).toBe(270);
    expect(tide?.mostUsedAttack).toEqual({ name: "Lightning Rondo", count: 2 });
    expect(rowan?.mostUsedAttack).toEqual({ name: "Burning Darkness", count: 3 });
  });

  it("counts retreats, turns and trainers", () => {
    expect(tide?.retreats).toBe(1);
    expect(rowan?.retreats).toBe(0);
    expect([tide?.turns, rowan?.turns]).toEqual([4, 4]);
    expect(tide?.trainerCounts.slice(0, 2)).toEqual([
      { name: "Electric Generator", count: 2 },
      { name: "Nest Ball", count: 2 },
    ]);
    expect(tide?.trainersPlayed).toBe(tide?.trainerCounts.reduce((n, t) => n + t.count, 0));
  });
});

describe("gameStats: real-001", () => {
  const g = gameStats(fixture("real-001"));
  const [pedro, bren] = g.players;

  it("matches the log", () => {
    expect(g.winner).toBe("brenfreeze");
    expect(g.winReason).toBe("prizes");
    expect(g.totalTurns).toBe(12);
    // 10 "used X on Y for N damage" lines; 7 "was Knocked Out" lines.
    expect([pedro?.attacks, bren?.attacks]).toEqual([4, 6]);
    expect([pedro?.knockOuts, bren?.knockOuts]).toEqual([4, 3]);
    expect(pedro?.biggestHit).toEqual({
      amount: 330,
      attack: "Mega Brave",
      pokemon: "Mega Lucario ex",
    });
    expect(bren?.biggestHit).toEqual({
      amount: 200,
      attack: "Phantom Dive",
      pokemon: "Dragapult ex",
    });
    expect(bren?.prizesTaken).toBe(6);
  });
});

describe("gameStats: edge cases", () => {
  it("only counts steps up to upTo", () => {
    const replay = fixture("sample-battle");
    const early = gameStats(replay, 0);
    expect(early.steps).toBe(1);
    expect(early.winner).toBeNull();
    expect(early.winReason).toBeNull();
    expect(early.players.every((p) => p.attacks === 0 && p.knockOuts === 0)).toBe(true);
    expect(gameStats(replay, 10_000).steps).toBe(replay.steps.length);
    expect(gameStats(replay, -5).steps).toBe(1);
  });

  it("reports a concede", () => {
    const g = gameStats(parse("Bob conceded."));
    expect(g.winner).toBe("Alice");
    expect(g.winReason).toBe("concede");
  });

  it("handles an empty-ish game without throwing", () => {
    const g = gameStats(parse());
    expect(g.winner).toBeNull();
    expect(g.players[0].biggestHit).toBeNull();
    expect(g.players[0].mostUsedAttack).toBeNull();
  });
});

describe("best performing card", () => {
  it("credits Knock Outs and Prize cards to the attacking Pokémon (sample-battle)", () => {
    const g = gameStats(fixture("sample-battle"));
    expect(g.best[0]).toMatchObject({
      player: "TidePool88",
      pokemon: "Iron Hands ex",
      basis: "attacks",
      prizes: 2,
      knockOuts: 1,
      damage: 120,
      topAttack: "Amp You Very Much",
    });
    expect(g.best[1]).toMatchObject({
      player: "Rowan_K",
      pokemon: "Charizard ex",
      prizes: 6,
      knockOuts: 3,
      damage: 750,
    });
  });

  it("ranks by Prize cards first (real-001: Mega Lucario ex, Dragapult ex)", () => {
    const g = gameStats(fixture("real-001"));
    expect(g.best.map((b) => [b?.pokemon, b?.prizes, b?.knockOuts])).toEqual([
      ["Mega Lucario ex", 5, 4],
      ["Dragapult ex", 6, 3],
    ]);
  });

  it("falls back to Ability use, then the Active Pokémon, before anyone attacks", () => {
    const r = fixture("real-001");
    const firstAttack = r.steps.findIndex((s) => s.action.type === "attack");
    const g = gameStats(r, firstAttack - 1);
    for (const b of g.best) expect(b?.basis).toMatch(/abilities|active/);
    expect(gameStats(r, 0).best.every((b) => b === null || b.basis === "active")).toBe(true);
  });
});

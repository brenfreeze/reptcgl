import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { UNKNOWN_CARD } from "@/lib/replay";
import { parseText } from "./helpers";

const r = parseText(readFileSync(join(__dirname, "../fixtures/real-003.txt"), "utf8"));
const at = (text: string, from = 0) => {
  const i = r.steps.findIndex((s, k) => k >= from && s.text === text);
  if (i < 0) throw new Error(`no step: ${text}`);
  return i;
};
const venom = (i: number) => r.steps[i]!.state.players["Venom_89"]!;

describe("real-003 (Venom_89 vs brenfreeze, IDs on)", () => {
  it("has no unrecognized lines and no ids left in card names", () => {
    expect(r.diagnostics.unknownLines).toEqual([]);
    for (const s of r.steps) {
      expect(s.text).not.toMatch(/\([a-z0-9-]+_/);
      for (const p of Object.values(s.state.players)) {
        for (const c of [...p.hand, ...p.discard])
          if (c !== UNKNOWN_CARD) expect(c).not.toMatch(/\(/);
      }
      if (s.state.stadium) expect(s.state.stadium.name).toBe("Team Rocket's Factory");
    }
  });

  it("foil ids (_ph, _sph) map to their card names", () => {
    expect(r.cardIds["Team Rocket's Factory"]).toEqual(["me2-5_203_ph"]);
    expect(r.cardIds["Pokégear 3.0"]).toEqual(["zsv10-5_84", "zsv10-5_84_sph"]);
  });

  it("Zapdos takes 60 recoil damage from Thundering Lightning", () => {
    const i = at("Venom_89's Zapdos took 60 damage.");
    expect(r.steps[i]!.action.type).toBe("placeCounters");
    expect(venom(i).active?.name).toBe("Zapdos");
    expect(venom(i).active?.damage).toBe((venom(i - 1).active?.damage ?? 0) + 60);
  });

  it("using the Stadium in play doesn't play a card from the hand", () => {
    const i = at("Venom_89 played Team Rocket's Factory.");
    expect(r.steps[i]!.action).toEqual({
      type: "useStadium",
      player: "Venom_89",
      card: "Team Rocket's Factory",
    });
    expect(venom(i).discard).toEqual(venom(i - 1).discard);
    expect(r.steps[i]!.state.stadium?.name).toBe("Team Rocket's Factory");
  });

  it("Gaia Crush discards the Stadium in play", () => {
    const i = at("Venom_89 discarded Team Rocket's Factory.");
    expect(r.steps[i]!.state.stadium).toBeNull();
    expect(venom(i).discard.at(-1)).toBe("Team Rocket's Factory");
    expect(venom(i).hand.length).toBe(venom(i - 1).hand.length);
  });

  it('"shuffled a card into their deck" is one unnamed card', () => {
    const i = at("Venom_89 shuffled a card into their deck.");
    expect(r.steps[i]!.action).toEqual({ type: "handToDeck", player: "Venom_89", count: 1 });
  });

  it("ends with the opponent conceding", () => {
    expect(r.steps.at(-1)!.state.winner).toBe("brenfreeze");
  });
});

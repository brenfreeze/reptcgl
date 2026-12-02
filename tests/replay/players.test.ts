import { describe, it, expect } from "vitest";
import { detectPlayers } from "@/lib/replay/players";
import type { Line } from "@/lib/replay/types";

const L = (...t: string[]): Line[] => t.map((text, i) => ({ text, depth: 0, lineNo: i + 1 }));

describe("detectPlayers", () => {
  it("uses 'decided to go first' for the first player", () => {
    expect(
      detectPlayers(
        L("Rowan_K decided to go first.", "TidePool88 drew 7 cards for the opening hand."),
      ),
    ).toEqual(["Rowan_K", "TidePool88"]);
  });

  it("uses 'decided to go second' for the second player", () => {
    expect(
      detectPlayers(
        L("Rowan_K decided to go second.", "TidePool88 drew 7 cards for the opening hand."),
      ),
    ).toEqual(["TidePool88", "Rowan_K"]);
  });

  it("falls back to the first Turn header when no decision line exists", () => {
    expect(
      detectPlayers(
        L(
          "Rowan_K won the coin toss.",
          "TidePool88 drew 7 cards for the opening hand.",
          "Turn # 1 - TidePool88's Turn",
        ),
      ),
    ).toEqual(["TidePool88", "Rowan_K"]);
  });

  it("uses order of first appearance when no decision or turn header exists", () => {
    expect(
      detectPlayers(
        L("TidePool88 chose heads for the opening coin flip.", "Rowan_K won the coin toss."),
      ),
    ).toEqual(["TidePool88", "Rowan_K"]);
  });

  it("handles names with spaces", () => {
    expect(
      detectPlayers(
        L("Ash Ketchum decided to go first.", "Gary Oak drew 7 cards for the opening hand."),
      ),
    ).toEqual(["Ash Ketchum", "Gary Oak"]);
  });

  it("handles names with underscores and digits", () => {
    expect(
      detectPlayers(
        L("TidePool88 chose tails for the opening coin flip.", "Rowan_K won the coin toss."),
      ),
    ).toEqual(["TidePool88", "Rowan_K"]);
  });

  it("treats a prefix name as a distinct player", () => {
    expect(
      detectPlayers(L("Ash_K drew 7 cards for the opening hand.", "Ash decided to go second.")),
    ).toEqual(["Ash_K", "Ash"]);
    expect(
      detectPlayers(L("Ash decided to go first.", "Ash_K drew 7 cards for the opening hand.")),
    ).toEqual(["Ash", "Ash_K"]);
  });

  it("returns null when only one player is found", () => {
    expect(
      detectPlayers(L("Rowan_K decided to go first.", "Turn # 1 - Rowan_K's Turn")),
    ).toBeNull();
  });

  it("returns null for empty input", () => {
    expect(detectPlayers([])).toBeNull();
  });

  it("detects the full example log start", () => {
    const log = L(
      "Setup",
      "TidePool88 chose heads for the opening coin flip.",
      "Rowan_K won the coin toss.",
      "Rowan_K decided to go second.",
      "TidePool88 drew 7 cards for the opening hand.",
      "Turn # 1 - TidePool88's Turn",
    );
    expect(detectPlayers(log)).toEqual(["TidePool88", "Rowan_K"]);
  });
});

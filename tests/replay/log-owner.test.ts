import { describe, expect, it } from "vitest";
import { A, B, parse } from "./helpers";

// PRD §6.5: the exporter sees their own draws by name. Header: Alice goes first, Bob second.
describe("logOwner", () => {
  it("is the player with more top-level named draws", () => {
    expect(parse(["Alice drew Boss's Orders.", "Bob drew a card."]).logOwner).toBe(A);
  });

  it("defaults to the second player when nobody has named draws", () => {
    expect(parse(["Alice drew a card.", "Bob drew a card."]).logOwner).toBe(B);
  });

  it("defaults to the second player on a tie", () => {
    expect(parse(["Alice drew Iono.", "Bob drew Arven."]).logOwner).toBe(B);
  });

  it("ignores named draws in sub-bullets (searches)", () => {
    const r = parse([
      "Alice played Ultra Ball.",
      "- Alice drew Pidgeot ex.",
      "- Alice drew Rare Candy.",
    ]);
    expect(r.logOwner).toBe(B);
  });
});

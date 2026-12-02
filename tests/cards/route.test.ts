import { beforeEach, describe, expect, it, vi } from "vitest";

const resolve = vi.fn(
  async (name: string, moves?: readonly string[], id?: string): Promise<unknown> => ({
    moves,
    ptcglId: id,
    id: `id-${name}`,
    low: "l",
    high: "h",
    category: null,
  }),
);
const { FAILED } = vi.hoisted(() => ({ FAILED: Symbol("lookup failed") }));
vi.mock("@/lib/cards/tcgdex", () => ({
  LOOKUP_FAILED: FAILED,
  lookupCardImage: (n: string, moves?: readonly string[], id?: string) => resolve(n, moves, id),
}));
vi.mock("@vercel/functions", () => ({ metric: vi.fn() }));

import { POST } from "@/app/api/card-images/route";

const req = (body: unknown, raw = false) =>
  new Request("http://x/api/card-images", {
    method: "POST",
    body: raw ? (body as string) : JSON.stringify(body),
  });

beforeEach(() => resolve.mockClear());

describe("POST /api/card-images", () => {
  it("passes each name's move hints to the resolver", async () => {
    await POST(req({ names: ["Thundurus", "Iono"], hints: { Thundurus: ["Thunderous Edge"] } }));
    expect(resolve).toHaveBeenCalledWith("Thundurus", ["Thunderous Edge"], undefined);
    expect(resolve).toHaveBeenCalledWith("Iono", [], undefined);
  });

  it("passes each name's TCG Live id to the resolver", async () => {
    await POST(
      req({ names: ["Iono", "Poké Pad"], ids: { Iono: "sv9_56", "Poké Pad": "me5-5_126" } }),
    );
    expect(resolve).toHaveBeenCalledWith("Iono", [], "sv9_56");
    expect(resolve).toHaveBeenCalledWith("Poké Pad", [], "me5-5_126");
  });

  it("resolves deduped names and skips the placeholder", async () => {
    const res = await POST(req({ names: ["A", "B", "A", "(unrevealed)"] }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Object.keys(body).sort()).toEqual(["A", "B"]);
    expect(resolve).toHaveBeenCalledTimes(2);
  });

  it.each([
    [{}],
    [{ names: [] }],
    [{ names: [""] }],
    [{ names: [1] }],
    [{ names: ["x".repeat(101)] }],
    [{ names: Array.from({ length: 301 }, (_, i) => `n${i}`) }],
    [{ names: ["A"], hints: { A: "Charge" } }],
    [{ names: ["A"], ids: { A: "nounderscore" } }],
    [{ names: ["A"], ids: { A: "sv9_56; drop" } }],
    [{ names: ["A"], ids: { A: 5 } }],
    [{ names: ["A"], ids: { A: `sv9_${"1".repeat(40)}` } }],
    [{ names: ["A"], hints: { A: Array.from({ length: 13 }, (_, i) => `m${i}`) } }],
  ])("400 on invalid input %#", async (body) => {
    expect((await POST(req(body))).status).toBe(400);
  });

  it("400 on malformed JSON", async () => {
    expect((await POST(req("{nope", true))).status).toBe(400);
  });

  it("leaves out names TCGdex didn't answer for, so the client asks again", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    resolve.mockImplementationOnce(async () => FAILED);
    resolve.mockImplementationOnce(async () => null);
    const res = await POST(req({ names: ["Busy", "NoArt"] }));
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).not.toHaveProperty("Busy");
    expect(body).toHaveProperty("NoArt", null);
  });
});

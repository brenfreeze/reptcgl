import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { encodeLog } from "@/lib/share/link";

const createShare = vi.fn<(text: string, players: [string, string]) => Promise<string>>();
vi.mock("@/lib/share/store", async (orig) => ({
  ...(await orig<typeof import("@/lib/share/store")>()),
  createShare: (text: string, players: [string, string]) => createShare(text, players),
}));
vi.mock("@vercel/functions", () => ({ metric: vi.fn(), waitUntil: vi.fn() }));

const { POST } = await import("@/app/api/share/route");
const { logHash, newShareId, readShare, SHARE_ID } = await import("@/lib/share/store");

const LOG = readFileSync(join(__dirname, "../fixtures/real-001.txt"), "utf8");
const post = (body: unknown) =>
  POST(
    new Request("http://x/api/share", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

describe("share store helpers", () => {
  it("makes 8-character base62 ids", () => {
    const ids = new Set(Array.from({ length: 200 }, newShareId));
    expect(ids.size).toBe(200);
    for (const id of ids) expect(id).toMatch(SHARE_ID);
  });

  it("hashes the same log to the same value", async () => {
    expect(await logHash(LOG)).toBe(await logHash(LOG));
    expect(await logHash(LOG)).not.toBe(await logHash(LOG + " "));
    expect(await logHash("")).toMatch(/^[0-9a-f]{64}$/);
  });

  it("reads nothing for malformed ids or without a database", async () => {
    vi.stubEnv("DATABASE_URL", "");
    expect(await readShare("../etc")).toBeNull();
    expect(await readShare("abcdefgh")).toBeNull();
    vi.unstubAllEnvs();
  });
});

describe("POST /api/share", () => {
  beforeEach(() => {
    vi.stubEnv("DATABASE_URL", "postgres://test");
    createShare.mockReset();
  });
  afterEach(() => vi.unstubAllEnvs());

  it("503 without a database, so the client falls back to a #log= link", async () => {
    vi.stubEnv("DATABASE_URL", "");
    const res = await post({ payload: await encodeLog(LOG) });
    expect(res.status).toBe(503);
    expect(createShare).not.toHaveBeenCalled();
  });

  it("stores a real battle log and returns its id", async () => {
    createShare.mockResolvedValue("Ab3dEf9h");
    const res = await post({ payload: await encodeLog(LOG) });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: "Ab3dEf9h" });
    expect(createShare).toHaveBeenCalledWith(LOG, ["PedroMZFC", "brenfreeze"]);
  });

  it("400 for bad JSON, a bad payload, or text that isn't a battle log", async () => {
    expect((await post("{nope")).status).toBe(400);
    expect((await post({})).status).toBe(400);
    expect((await post({ payload: "v1.!!!" })).status).toBe(400);
    expect((await post({ payload: await encodeLog("just some text") })).status).toBe(400);
    expect((await post({ payload: "v1." + "A".repeat(130_000) })).status).toBe(400);
    expect(createShare).not.toHaveBeenCalled();
  });

  it("500 when the insert fails", async () => {
    createShare.mockRejectedValue(new Error("db down"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await post({ payload: await encodeLog(LOG) });
    expect(res.status).toBe(500);
  });
});

describe("link preview pre-warm", () => {
  it("asks for the new replay's preview image in the background", async () => {
    const { waitUntil } = await import("@vercel/functions");
    vi.stubEnv("DATABASE_URL", "postgres://test");
    createShare.mockResolvedValue("AbCd1234");
    const fetchMock = vi.fn<(url: string | URL) => Promise<Response>>(() =>
      Promise.resolve(new Response("x")),
    );
    vi.stubGlobal("fetch", fetchMock);
    const res = await post({ payload: await encodeLog(LOG) });
    expect(res.status).toBe(201);
    expect(waitUntil).toHaveBeenCalled();
    expect(String(fetchMock.mock.calls.at(-1)?.[0])).toBe("http://x/r/AbCd1234/og.jpg");
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
});

import { describe, expect, it, vi } from "vitest";
import { prefetchCardImages } from "@/lib/cards/client";

describe("prefetchCardImages", () => {
  it("coalesces calls made in the same task into one request, and skips cached names", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const { names } = JSON.parse(String(init?.body)) as { names: string[] };
      return new Response(JSON.stringify(Object.fromEntries(names.map((n) => [n, null]))));
    });
    vi.stubGlobal("fetch", fetchMock);
    // Like card tiles' effects in one React commit, then the shell's bulk prefetch.
    prefetchCardImages(["Pikachu"]);
    prefetchCardImages(["Raichu", "Pikachu"]);
    prefetchCardImages(["Pikachu", "Raichu", "Iono"]);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const body = JSON.parse(String(fetchMock.mock.calls[0]![1]!.body)) as { names: string[] };
    expect(body.names.sort()).toEqual(["Iono", "Pikachu", "Raichu"]);

    await new Promise((r) => setTimeout(r, 0)); // let the response commit
    prefetchCardImages(["Pikachu", "Iono"]);
    await new Promise((r) => setTimeout(r, 0));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it("sends ids, and re-fetches a cached name when its id changes", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const { names } = JSON.parse(String(init?.body)) as { names: string[] };
      return new Response(JSON.stringify(Object.fromEntries(names.map((n) => [n, null]))));
    });
    vi.stubGlobal("fetch", fetchMock);
    const bodyOf = (i: number) =>
      JSON.parse(String(fetchMock.mock.calls[i]![1]!.body)) as {
        names: string[];
        ids?: Record<string, string>;
      };

    prefetchCardImages(["Zacian", "Plain"], undefined, { Zacian: "sv1_10" });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(bodyOf(0).ids).toEqual({ Zacian: "sv1_10" }); // only names in the batch with an id
    await new Promise((r) => setTimeout(r, 0));

    prefetchCardImages(["Zacian", "Plain"], undefined, { Zacian: "sv1_10" }); // unchanged
    await new Promise((r) => setTimeout(r, 0));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    prefetchCardImages(["Zacian", "Plain"], undefined, { Zacian: "sv5_99" }); // different printing
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(bodyOf(1).names).toEqual(["Zacian"]);
    expect(bodyOf(1).ids).toEqual({ Zacian: "sv5_99" });
    await new Promise((r) => setTimeout(r, 0));

    prefetchCardImages(["Plain2"]); // no ids: key omitted
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(bodyOf(2)).toEqual({ names: ["Plain2"] });
    vi.unstubAllGlobals();
  });

  it("asks again for names the server couldn't resolve, then gives up with null", async () => {
    vi.useFakeTimers();
    const asked: string[][] = [];
    // "Flaky" is left out once (TCGdex busy), then resolved; "Gone" is never answered.
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const { names } = JSON.parse(String(init?.body)) as { names: string[] };
      asked.push([...names].sort());
      const out: Record<string, unknown> = {};
      for (const n of names) {
        if (n === "Flaky" && asked.length > 1)
          out[n] = { id: "x", low: "l", high: "h", category: null };
      }
      return new Response(JSON.stringify(out));
    });
    vi.stubGlobal("fetch", fetchMock);
    const { RETRY_MS } = await import("@/lib/cards/client");
    prefetchCardImages(["Flaky", "Gone"]);
    await vi.advanceTimersByTimeAsync(0);
    expect(asked).toEqual([["Flaky", "Gone"]]);
    await vi.advanceTimersByTimeAsync(RETRY_MS[0]!);
    expect(asked[1]).toEqual(["Flaky", "Gone"]);
    // Flaky is settled now; Gone keeps being retried until the retries run out.
    for (const ms of RETRY_MS.slice(1)) await vi.advanceTimersByTimeAsync(ms);
    expect(asked.slice(2)).toEqual([["Gone"], ["Gone"]]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked).toHaveLength(RETRY_MS.length + 1); // no more after giving up
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
});

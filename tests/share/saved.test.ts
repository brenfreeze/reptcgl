import { beforeEach, describe, expect, it } from "vitest";
import {
  isSaved,
  listSaved,
  MAX_SAVED,
  removeSaved,
  SAVED_KEY,
  saveReplay,
  subscribeSaved,
} from "@/lib/storage/saved";

class MemoryStorage {
  m = new Map<string, string>();
  full = false;
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    if (this.full) throw new DOMException("quota", "QuotaExceededError");
    this.m.set(k, v);
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
}
let store: MemoryStorage;
beforeEach(() => {
  store = new MemoryStorage();
  (globalThis as { localStorage?: unknown }).localStorage = store;
});

const entry = (id: string) => ({
  id,
  players: ["Alice", "Bob"] as [string, string],
  winner: "Alice",
});

describe("saved replays (links, in localStorage)", () => {
  it("saves links newest first, no log text, and dedupes the same replay", () => {
    expect(saveReplay(entry("AAAAaaaa"), 1)).toBe(true);
    expect(saveReplay(entry("BBBBbbbb"), 2)).toBe(true);
    expect(saveReplay(entry("AAAAaaaa"), 3)).toBe(true);
    expect(listSaved().map((r) => [r.id, r.savedAt])).toEqual([
      ["AAAAaaaa", 3],
      ["BBBBbbbb", 2],
    ]);
    expect(listSaved()[0]).not.toHaveProperty("text");
    expect(isSaved("BBBBbbbb")).toBe(true);
    expect(isSaved("CCCCcccc")).toBe(false);
  });

  it("still reads entries saved before links existed (they carry the log)", () => {
    const legacy = { id: "1a2b3c4d", players: ["A", "B"], winner: null, savedAt: 5, text: "log" };
    store.m.set(SAVED_KEY, JSON.stringify([legacy]));
    expect(listSaved()).toEqual([legacy]);
    saveReplay(entry("AAAAaaaa"), 6);
    expect(listSaved().map((r) => r.id)).toEqual(["AAAAaaaa", "1a2b3c4d"]);
  });

  it("removes by id and notifies subscribers", () => {
    let calls = 0;
    const off = subscribeSaved(() => calls++);
    saveReplay(entry("AAAAaaaa"));
    removeSaved("AAAAaaaa");
    off();
    saveReplay(entry("BBBBbbbb"));
    expect(calls).toBe(2);
    expect(listSaved().map((r) => r.id)).toEqual(["BBBBbbbb"]);
  });

  it("returns the same array while nothing changed (useSyncExternalStore)", () => {
    saveReplay(entry("AAAAaaaa"));
    expect(listSaved()).toBe(listSaved());
  });

  it("keeps at most MAX_SAVED", () => {
    for (let i = 0; i < MAX_SAVED + 5; i++) saveReplay(entry(`id${String(i).padStart(6, "0")}`), i);
    expect(listSaved()).toHaveLength(MAX_SAVED);
    expect(listSaved()[0]!.id).toBe(`id${String(MAX_SAVED + 4).padStart(6, "0")}`);
  });

  it("survives bad data, a full quota and missing storage", () => {
    store.m.set(SAVED_KEY, "{not json");
    expect(listSaved()).toEqual([]);
    store.m.set(SAVED_KEY, JSON.stringify([{ nope: 1 }, null]));
    expect(listSaved()).toEqual([]);
    store.full = true;
    expect(saveReplay(entry("AAAAaaaa"))).toBe(false);
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get() {
        throw new Error("blocked");
      },
    });
    expect(listSaved()).toEqual([]);
    expect(saveReplay(entry("AAAAaaaa"))).toBe(false);
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: store,
      writable: true,
    });
  });
});

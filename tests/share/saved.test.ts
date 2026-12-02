import { beforeEach, describe, expect, it } from "vitest";
import {
  isSavedText,
  listSaved,
  logId,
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

const meta = { players: ["Alice", "Bob"] as [string, string], winner: "Alice" };

describe("saved replays (localStorage)", () => {
  it("saves newest first and dedupes the same log", () => {
    expect(saveReplay("log A", meta, 1)).toBe(true);
    expect(saveReplay("log B", meta, 2)).toBe(true);
    expect(saveReplay("log A", meta, 3)).toBe(true);
    expect(listSaved().map((r) => [r.text, r.savedAt])).toEqual([
      ["log A", 3],
      ["log B", 2],
    ]);
    expect(isSavedText("log B")).toBe(true);
    expect(isSavedText("log C")).toBe(false);
  });

  it("removes by id and notifies subscribers", () => {
    let calls = 0;
    const off = subscribeSaved(() => calls++);
    saveReplay("log A", meta);
    removeSaved(logId("log A"));
    off();
    saveReplay("log B", meta);
    expect(calls).toBe(2);
    expect(listSaved().map((r) => r.text)).toEqual(["log B"]);
  });

  it("returns the same array while nothing changed (useSyncExternalStore)", () => {
    saveReplay("log A", meta);
    expect(listSaved()).toBe(listSaved());
  });

  it("keeps at most MAX_SAVED", () => {
    for (let i = 0; i < MAX_SAVED + 5; i++) saveReplay(`log ${i}`, meta, i);
    expect(listSaved()).toHaveLength(MAX_SAVED);
    expect(listSaved()[0]!.text).toBe(`log ${MAX_SAVED + 4}`);
  });

  it("survives bad data, a full quota and missing storage", () => {
    store.m.set(SAVED_KEY, "{not json");
    expect(listSaved()).toEqual([]);
    store.m.set(SAVED_KEY, JSON.stringify([{ nope: 1 }, null]));
    expect(listSaved()).toEqual([]);
    store.full = true;
    expect(saveReplay("log A", meta)).toBe(false);
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get() {
        throw new Error("blocked");
      },
    });
    expect(listSaved()).toEqual([]);
    expect(saveReplay("log A", meta)).toBe(false);
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: store,
      writable: true,
    });
  });
});

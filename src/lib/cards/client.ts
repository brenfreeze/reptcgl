"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { CardImage, CardImageMap } from "./types";

const BATCH = 300;

// Module-level session cache. `cache` is replaced (never mutated) so snapshots are stable.
let cache: CardImageMap = {};
const inFlight = new Set<string>();
const listeners = new Set<() => void>();

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};
const getSnapshot = () => cache;
const getServerSnapshot = () => cache;

function commit(entries: CardImageMap) {
  cache = { ...cache, ...entries };
  listeners.forEach((l) => l());
}

// Move hints per card name (from collectCardHints) and the hint signature each cached entry was
// resolved with, so a replay that reveals moves re-resolves a card first fetched without them.
const hintsByName = new Map<string, string[]>();
const resolvedWith = new Map<string, string>();
const idsByName = new Map<string, string>();
const sigOf = (name: string) =>
  `${idsByName.get(name) ?? ""}#${(hintsByName.get(name) ?? []).join("|")}`;
const hasSig = (name: string) => idsByName.has(name) || (hintsByName.get(name)?.length ?? 0) > 0;

async function fetchBatch(names: string[]) {
  let result: CardImageMap = {};
  const hints = Object.fromEntries(
    names.flatMap((n) => {
      const h = hintsByName.get(n);
      return h?.length ? [[n, h.slice(0, 12)]] : [];
    }),
  );
  const ids = Object.fromEntries(
    names.flatMap((n) => {
      const id = idsByName.get(n);
      return id ? [[n, id]] : [];
    }),
  );
  for (const n of names) resolvedWith.set(n, sigOf(n));
  try {
    const res = await fetch("/api/card-images", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        names,
        ...(Object.keys(hints).length ? { hints } : {}),
        ...(Object.keys(ids).length ? { ids } : {}),
      }),
    });
    if (res.ok) result = (await res.json()) as CardImageMap;
  } catch {
    // fall through: every name gets null below
  }
  const entries: CardImageMap = {};
  for (const n of names) entries[n] = result[n] ?? null;
  for (const n of names) inFlight.delete(n);
  commit(entries);
}

// Names requested during the current task. Every component's effect in one React commit runs
// in the same task (children before parents), so flushing in a microtask sends one request per
// commit instead of one per card tile.
const queued = new Set<string>();
let flushScheduled = false;

function flush() {
  flushScheduled = false;
  const names = [...queued];
  queued.clear();
  for (let i = 0; i < names.length; i += BATCH) void fetchBatch(names.slice(i, i + BATCH));
}

/**
 * Request images for names not yet cached or in flight. Failures cache null (text fallback).
 * `hints` (card name → attack/Ability names used) pick the right printing among same-named cards;
 * `ids` (card name → TCG Live card id) name the exact printing.
 */
export function prefetchCardImages(
  names: string[],
  hints?: Record<string, string[]>,
  ids?: Record<string, string>,
): void {
  if (hints) for (const [n, h] of Object.entries(hints)) hintsByName.set(n, h);
  if (ids) for (const [n, id] of Object.entries(ids)) idsByName.set(n, id);
  for (const n of names) {
    const stale = n in cache && hasSig(n) && resolvedWith.get(n) !== sigOf(n);
    if (!n || (n in cache && !stale) || inFlight.has(n)) continue;
    inFlight.add(n);
    queued.add(n);
  }
  if (queued.size && !flushScheduled) {
    flushScheduled = true;
    queueMicrotask(flush);
  }
}

/** Entries for the requested names only. A missing key means still loading. */
export function useCardImages(names: readonly string[]): CardImageMap {
  const all = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  useEffect(() => {
    prefetchCardImages(names as string[]);
  }, [names]);
  return useMemo(() => {
    const out: CardImageMap = {};
    for (const n of names) if (n in all) out[n] = all[n] ?? null;
    return out;
  }, [all, names]);
}

/** undefined = loading, null = no image, otherwise the image. */
export function useCardImage(name: string | null): CardImage | null | undefined {
  const names = useMemo(() => (name ? [name] : []), [name]);
  const map = useCardImages(names);
  return name ? map[name] : null;
}

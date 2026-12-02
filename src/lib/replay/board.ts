// Board lookup helpers shared by classify (read-only) and reduce (on Immer drafts).
import type { GameState, PlayerId, Pokemon, Zone } from "./types";

export interface Found {
  owner: PlayerId;
  zone: Zone;
  index: number;
  mon: Pokemon;
}

export const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Case-insensitive exact match. Prefers `zoneHint`; otherwise Active, then first Bench match. */
export function findPokemon(
  state: GameState,
  owner: PlayerId,
  name: string,
  zoneHint?: Zone,
): Found | null {
  const p = state.players[owner];
  if (!p) return null;
  const act: Found | null =
    p.active && sameName(p.active.name, name)
      ? { owner, zone: "active", index: 0, mon: p.active }
      : null;
  const bi = p.bench.findIndex((m) => sameName(m.name, name));
  const benchMon = p.bench[bi];
  const ben: Found | null = benchMon ? { owner, zone: "bench", index: bi, mon: benchMon } : null;
  return zoneHint === "bench" ? (ben ?? act) : (act ?? ben);
}

/**
 * For free-text lines (counters, heals): the longest `"<player>'s <pokemon>"` mention, matched
 * case-insensitively and only at the start of the text or after whitespace.
 */
export function mention(state: GameState, players: readonly PlayerId[], text: string) {
  const low = text.toLowerCase();
  let best: (Found & { keyLength: number }) | null = null;
  for (const owner of players) {
    const p = state.players[owner];
    if (!p) continue;
    const all: Found[] = [];
    if (p.active) all.push({ owner, zone: "active", index: 0, mon: p.active });
    p.bench.forEach((mon, index) => all.push({ owner, zone: "bench", index, mon }));
    for (const f of all) {
      const key = `${owner}'s ${f.mon.name}`.toLowerCase();
      if (!containsAtBoundary(low, key)) continue;
      if (!best || key.length > best.keyLength) best = { ...f, keyLength: key.length };
    }
  }
  return best;
}

function containsAtBoundary(haystack: string, needle: string) {
  for (let i = haystack.indexOf(needle); i >= 0; i = haystack.indexOf(needle, i + 1)) {
    if (i === 0 || /\s/.test(haystack[i - 1] ?? "")) return true;
  }
  return false;
}

/** Every Pokémon a player has in play, Active first. */
export function inPlay(state: GameState, owner: PlayerId): Found[] {
  const p = state.players[owner];
  if (!p) return [];
  const all: Found[] = [];
  if (p.active) all.push({ owner, zone: "active", index: 0, mon: p.active });
  p.bench.forEach((mon, index) => all.push({ owner, zone: "bench", index, mon }));
  return all;
}

export function findByUid(state: GameState, owner: PlayerId, uid: number): Found | null {
  return inPlay(state, owner).find((f) => f.mon.uid === uid) ?? null;
}

/**
 * Resolve a Pokémon named in a line whose owner can't be trusted. TCG Live writes damage-counter
 * lines like "PedroMZFC put 2 damage counters on brenfreeze's Okidogi" where Okidogi is
 * PedroMZFC's. Try each owner in `owners` order, first one that has a Pokémon with that name wins.
 * Among same-named Pokémon of that owner:
 * - "fresh": least damaged, then most recently put into play (e.g. Risky Ruins hits the new one)
 * - "source": one carrying at least `amount` damage, else the most damaged
 */
export function resolveLoose(
  state: GameState,
  owners: readonly PlayerId[],
  name: string,
  prefer: "fresh" | "source",
  amount = 0,
): Found | null {
  for (const owner of new Set(owners)) {
    const cands = inPlay(state, owner).filter((f) => sameName(f.mon.name, name));
    if (!cands.length) continue;
    const sorted = [...cands].sort((a, b) =>
      prefer === "fresh"
        ? a.mon.damage - b.mon.damage || b.mon.uid - a.mon.uid
        : Number(b.mon.damage >= amount) - Number(a.mon.damage >= amount) ||
          b.mon.damage - a.mon.damage,
    );
    return sorted[0] ?? null;
  }
  return null;
}

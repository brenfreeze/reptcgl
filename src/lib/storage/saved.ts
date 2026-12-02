// Saved replays, kept in this browser's localStorage (a stand-in until the IndexedDB store of
// PRD §5). Only the raw log text is stored; opening one re-parses it. Every storage access is
// wrapped: private windows and blocked site data make localStorage throw or come back empty.

export interface SavedReplay {
  /** Hash of the log text: saving the same log twice keeps one entry. */
  id: string;
  players: [string, string];
  winner: string | null;
  savedAt: number;
  text: string;
}

export const SAVED_KEY = "reptcgl:saved";
export const MAX_SAVED = 50;

/** FNV-1a, 32-bit, as 8 hex chars. Enough to dedupe a person's own saves. */
export function logId(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

const isSaved = (x: unknown): x is SavedReplay => {
  const r = x as SavedReplay;
  return (
    !!r &&
    typeof r.id === "string" &&
    typeof r.text === "string" &&
    typeof r.savedAt === "number" &&
    Array.isArray(r.players) &&
    r.players.length === 2
  );
};

// Snapshot cache: useSyncExternalStore needs the same array back while nothing changed.
let lastRaw: string | null | undefined;
let lastList: SavedReplay[] = [];
const EMPTY: SavedReplay[] = [];

export function listSaved(): SavedReplay[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(SAVED_KEY);
  } catch {
    return EMPTY;
  }
  if (raw === lastRaw) return lastList;
  lastRaw = raw;
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    lastList = Array.isArray(parsed) ? parsed.filter(isSaved) : [];
  } catch {
    lastList = [];
  }
  return lastList;
}

const listeners = new Set<() => void>();
export function subscribeSaved(f: () => void): () => void {
  listeners.add(f);
  const onStorage = (e: StorageEvent) => {
    if (e.key === SAVED_KEY) f();
  };
  // Other tabs saving or deleting.
  if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(f);
    if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
  };
}

function write(list: SavedReplay[]): boolean {
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(list));
  } catch {
    return false; // quota or blocked storage
  }
  listeners.forEach((f) => f());
  return true;
}

/** Save (or re-save to the top) a log. False if the browser refused to store it. */
export function saveReplay(
  text: string,
  meta: { players: [string, string]; winner: string | null },
  now = Date.now(),
): boolean {
  const id = logId(text);
  const rest = listSaved().filter((r) => r.id !== id);
  return write([{ id, text, savedAt: now, ...meta }, ...rest].slice(0, MAX_SAVED));
}

export function removeSaved(id: string): boolean {
  return write(listSaved().filter((r) => r.id !== id));
}

export function isSavedText(text: string): boolean {
  const id = logId(text);
  return listSaved().some((r) => r.id === id);
}

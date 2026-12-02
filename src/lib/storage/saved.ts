// Saved replays: links to stored replays (/r/<id>), kept in this browser's localStorage. The log
// itself lives on the server; a saved entry is just its id and a label. Every storage access is
// wrapped: private windows and blocked site data make localStorage throw or come back empty.

export interface SavedReplay {
  /** The stored replay's id (/r/<id>). Entries saved before links existed use a hash of `text`. */
  id: string;
  players: [string, string];
  winner: string | null;
  savedAt: number;
  /** Only in entries saved before links existed: the log itself, opened locally. */
  text?: string;
}

export const SAVED_KEY = "reptcgl:saved";
export const MAX_SAVED = 50;

const isEntry = (x: unknown): x is SavedReplay => {
  const r = x as SavedReplay;
  return (
    !!r &&
    typeof r.id === "string" &&
    (r.text === undefined || typeof r.text === "string") &&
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
    lastList = Array.isArray(parsed) ? parsed.filter(isEntry) : [];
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

/** Save (or re-save to the top) a link to a stored replay. False if the browser refused. */
export function saveReplay(
  entry: { id: string; players: [string, string]; winner: string | null },
  now = Date.now(),
): boolean {
  const rest = listSaved().filter((r) => r.id !== entry.id);
  return write(
    [{ id: entry.id, players: entry.players, winner: entry.winner, savedAt: now }, ...rest].slice(
      0,
      MAX_SAVED,
    ),
  );
}

export function removeSaved(id: string): boolean {
  return write(listSaved().filter((r) => r.id !== id));
}

export function isSaved(id: string): boolean {
  return listSaved().some((r) => r.id === id);
}

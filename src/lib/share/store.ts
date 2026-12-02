// Short share links, stored in Neon Postgres (table `shares`, db/migrations/001_shares.sql).
// Server only: it reads DATABASE_URL. The stored payload is the same compressed string a
// #log= link carries, so a row is ~2.5 KB and decoding is shared with the no-database links.
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { decodeLog, encodeLog } from "./link";

/** 8 characters of base62: ~47 bits, plenty for links people share by hand. */
export const SHARE_ID = /^[0-9A-Za-z]{8}$/;
const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

export function newShareId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  // 256 % 62 bias is negligible for an unguessable-enough id; ids aren't secrets.
  return Array.from(bytes, (b) => ALPHABET[b % 62]).join("");
}

export async function logHash(text: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

let client: NeonQueryFunction<false, false> | null = null;
/** Null when no database is configured (local dev: Neon's variables can't be pulled). */
function db(): NeonQueryFunction<false, false> | null {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  client ??= neon(url);
  return client;
}

/**
 * e2e only: `SHARE_STORE=memory` keeps shares in this server process instead of Neon, so tests
 * exercise the real paste → store → /r/<id> flow without touching the database. Never set it in
 * a deployment: rows vanish on restart.
 */
type MemoryRows = Map<string, { hash: string; payload: string }>;
// On globalThis: the API route and the /r/ page are separate bundles, each with its own copy of
// this module, but they run in one server process.
const g = globalThis as { __reptcglShares?: MemoryRows };
const memory: MemoryRows | null =
  process.env.SHARE_STORE === "memory" ? (g.__reptcglShares ??= new Map()) : null;

export const hasShareStore = () => !!memory || !!process.env.DATABASE_URL;

/**
 * Store a log and return its id. The same log always gets the same id (dedupe on its hash).
 * Throws when there is no database or the insert fails.
 */
export async function createShare(text: string, players: [string, string]): Promise<string> {
  const hash = await logHash(text);
  const payload = await encodeLog(text);
  if (memory) {
    for (const [id, row] of memory) if (row.hash === hash) return id;
    const id = newShareId();
    memory.set(id, { hash, payload });
    void players;
    return id;
  }
  const sql = db();
  if (!sql) throw new Error("no share store");
  for (let attempt = 0; attempt < 3; attempt++) {
    const id = newShareId();
    try {
      // ON CONFLICT on the hash returns the existing row's id; an id clash (PK) throws and retries.
      const rows = (await sql.query(
        `INSERT INTO shares (id, log_hash, payload, players) VALUES ($1, $2, $3, $4)
         ON CONFLICT (log_hash) DO UPDATE SET log_hash = EXCLUDED.log_hash
         RETURNING id`,
        [id, hash, payload, players],
      )) as { id: string }[];
      const got = rows[0]?.id;
      if (got) return got;
    } catch (e) {
      if (attempt === 2 || !/shares_pkey/.test(String(e))) throw e;
    }
  }
  throw new Error("could not allocate a share id");
}

/**
 * The log stored under `id`, or null when there is none (bad id, unknown id, no database).
 * Throws on a database error, so a cached caller never caches an outage as "not found".
 */
export async function readShare(id: string): Promise<string | null> {
  if (!SHARE_ID.test(id)) return null;
  if (memory) {
    const row = memory.get(id);
    return row ? await decodeLog(row.payload) : null;
  }
  const sql = db();
  if (!sql) return null;
  const rows = (await sql.query("SELECT payload FROM shares WHERE id = $1", [id])) as {
    payload: string;
  }[];
  const payload = rows[0]?.payload;
  return payload ? await decodeLog(payload) : null;
}

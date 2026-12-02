import { cacheLife } from "next/cache";
import type { CardAttack, CardCategory, CardImage, TrainerType } from "./types";

// Server-side card lookup against TCGdex. We only resolve URLs: images are never downloaded or
// re-hosted (PRD §8.3), the browser loads them straight from assets.tcgdex.net.
// Cached helpers retry transient errors (fetchRetry), then THROW so a failure is never cached;
// lookupCardImage() turns that into LOOKUP_FAILED and resolveCardImage() into null.

const API = "https://api.tcgdex.net/v2/en";
const TIMEOUT_MS = 8000;

interface Brief {
  id: string;
  localId: string;
  name: string;
  image?: string;
}

interface SetInfo {
  releaseDate: string;
  official: number;
  /** Official set code, e.g. "DLR" (what TCG Live deck lists and Limitless use). */
  code: string | null;
}

/** Waits between TCGdex attempts. TCGdex answers 503 under load; a short retry usually works. */
export const RETRY_DELAYS_MS = [250, 800];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * fetch() with retries for transient failures: network errors, timeouts, 429 and 5xx. Other
 * statuses (404 included) return at once. After the last attempt the error or response stands.
 */
async function fetchRetry(url: string): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const last = attempt >= RETRY_DELAYS_MS.length;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (last || !(res.status === 429 || res.status >= 500)) return res;
    } catch (e) {
      if (last) throw e;
    }
    await sleep(RETRY_DELAYS_MS[attempt]! * (0.75 + Math.random() * 0.5));
  }
}

async function getJson(url: string): Promise<unknown> {
  const res = await fetchRetry(url);
  if (!res.ok) throw new Error(`TCGdex ${res.status}`);
  return res.json();
}

const setIdOf = (cardId: string): string => cardId.slice(0, cardId.lastIndexOf("-"));

async function fetchSetInfo(setId: string): Promise<SetInfo> {
  "use cache";
  cacheLife("weeks");
  const d = (await getJson(`${API}/sets/${encodeURIComponent(setId)}`)) as {
    releaseDate?: string;
    cardCount?: { official?: number };
    abbreviation?: { official?: string };
  };
  return {
    releaseDate: d.releaseDate ?? "",
    official: d.cardCount?.official ?? 0,
    code: d.abbreviation?.official ?? null,
  };
}

interface CardDetail {
  name: string;
  /** TCGdex image base URL; absent until TCGdex has scanned the printing. */
  image?: string;
  localId: string;
  category: CardCategory | null;
  trainerType: TrainerType | null;
  /** Attack and Ability names, lowercased. Identical lists = the same card reprinted. */
  moves: string[];
  /** Attacks with effect text, as printed. */
  attacks: CardAttack[];
}

export const plainText = (html: string): string =>
  html
    .replace(/<[^>]*>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

const withAttacks = (d: CardDetail) => (d.attacks.length ? { attacks: d.attacks } : {});

const TRAINER_TYPES: readonly TrainerType[] = ["Supporter", "Item", "Tool", "Stadium"];

type RawCard = {
  trainerType?: string;
  name?: string;
  image?: string;
  localId?: string;
  category?: string;
  attacks?: { name?: string; effect?: string }[];
  abilities?: { name?: string }[];
};

function toDetail(cardId: string, d: RawCard): CardDetail {
  const category =
    d.category === "Pokemon" || d.category === "Trainer" || d.category === "Energy"
      ? d.category
      : null;
  const moves = [...(d.abilities ?? []), ...(d.attacks ?? [])]
    .map((m) => (m.name ?? "").toLowerCase())
    .filter(Boolean);
  return {
    name: d.name ?? "",
    ...(d.image ? { image: d.image } : {}),
    localId: d.localId ?? cardId.slice(cardId.lastIndexOf("-") + 1),
    category,
    trainerType: TRAINER_TYPES.find((t) => t === d.trainerType) ?? null,
    moves,
    // Newer sets mark Energy symbols up as HTML (<span class="energy-symbol Fire">Fire</span>):
    // keep the words.
    attacks: (d.attacks ?? []).flatMap((a) =>
      a.name && a.effect ? [{ name: a.name, effect: plainText(a.effect) }] : [],
    ),
  };
}

async function fetchDetail(cardId: string): Promise<CardDetail> {
  "use cache";
  cacheLife("weeks"); // a printing's text never changes
  return toDetail(cardId, (await getJson(`${API}/cards/${encodeURIComponent(cardId)}`)) as RawCard);
}

/**
 * One card by TCGdex id, or null if TCGdex doesn't have it (404). Not a throw: errors thrown
 * inside "use cache" reach the caller with their message redacted in production. Days, not
 * weeks: `image` appears once TCGdex images a new set.
 */
async function fetchCard(cardId: string): Promise<CardDetail | null> {
  "use cache";
  cacheLife("days");
  const res = await fetchRetry(`${API}/cards/${encodeURIComponent(cardId)}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`TCGdex ${res.status}`);
  return toDetail(cardId, (await res.json()) as RawCard);
}

async function fetchBriefs(name: string): Promise<Brief[]> {
  "use cache";
  // Days, not weeks: TCGdex adds images for new sets after release, and briefs carry `image`.
  cacheLife("days");
  const data = await getJson(`${API}/cards?name=eq:${encodeURIComponent(name)}`);
  return Array.isArray(data) ? (data as Brief[]) : [];
}

/** At most this many printings get their details fetched to match moves. */
const MAX_DETAILS = 40;

// --- Limitless TCG fallback -------------------------------------------------------------------
// Limitless hosts art for new sets before TCGdex does. Its CDN paths follow the official set code
// and number, which TCGdex gives us even when it has no image. There is no public API or stated
// reuse terms, so this is off in production unless CARD_IMAGES_LIMITLESS=1 (ask them first).

const LIMITLESS = "https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/tpci";

export function limitlessFallbackEnabled(): boolean {
  const v = process.env.CARD_IMAGES_LIMITLESS;
  if (v === "1" || v === "true") return true;
  if (v === "0" || v === "false") return false;
  return process.env.NODE_ENV !== "production";
}

/** Limitless image URLs for a printing: SM (274×381) for tiles, LG (460×640) for previews. */
export function limitlessUrls(code: string, localId: string): { low: string; high: string } {
  const num = /^\d+$/.test(localId) ? localId.padStart(3, "0") : localId;
  const base = `${LIMITLESS}/${code}/${code}_${num}_R_EN`;
  return { low: `${base}_SM.png`, high: `${base}_LG.png` };
}

async function limitlessExists(url: string): Promise<boolean> {
  "use cache";
  cacheLife("days");
  const res = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (res.ok) return true;
  if (res.status === 403 || res.status === 404) return false;
  throw new Error(`Limitless ${res.status}`); // transient: don't cache
}

async function resolveUncached(
  name: string,
  moves: readonly string[],
  limitless: boolean,
): Promise<CardImage | null> {
  "use cache";
  cacheLife("days");
  // Every real printing, with or without an image (TCG Pocket cards are a different game).
  const briefs = (await fetchBriefs(name)).filter((b) => !b.image?.includes("/tcgp/"));
  if (briefs.length === 0) return null;

  const setIds = [...new Set(briefs.map((b) => setIdOf(b.id)))];
  const infos = new Map<string, SetInfo>();
  await Promise.all(
    setIds.map(async (id) => {
      infos.set(id, await fetchSetInfo(id));
    }),
  );
  const rank = (b: Brief) => {
    const info = infos.get(setIdOf(b.id));
    const n = Number(b.localId);
    const regular = info && Number.isFinite(n) && n <= info.official ? 0 : 1;
    return { date: info?.releaseDate ?? "", regular, n: Number.isFinite(n) ? n : Infinity };
  };
  // Regular prints read best at tile size; among those, the newest set wins.
  const byPreference = (x: Brief, y: Brief) => {
    const a = rank(x);
    const b = rank(y);
    return (
      a.regular - b.regular || b.date.localeCompare(a.date) || a.n - b.n || x.id.localeCompare(y.id)
    );
  };
  const ordered = [...briefs].sort(byPreference);

  // Details (moves, category) for the candidates, in preference order.
  const candidates = ordered.slice(0, MAX_DETAILS);
  const details = new Map<string, CardDetail>();
  const need = moves.length > 0 ? candidates : candidates.slice(0, 1);
  await Promise.all(
    need.map(async (b) => {
      details.set(b.id, await fetchDetail(b.id));
    }),
  );

  // 1. Identify the printing in play: the one whose attacks/Abilities match the log's moves.
  const wanted = moves.map((m) => m.toLowerCase());
  const score = (b: Brief) => {
    const have = details.get(b.id)?.moves ?? [];
    return wanted.filter((m) => have.includes(m)).length;
  };
  const best = Math.max(0, ...candidates.map(score));
  const identified = (best > 0 ? candidates.filter((b) => score(b) === best) : ordered)[0];
  if (!identified) return null;

  // 2. Its art: from TCGdex; else the exact printing from Limitless (if enabled); else a TCGdex
  //    reprint with the same moves (same card, different set). Never a different card that
  //    happens to share the name: no art beats wrong art.
  if (!identified.image && limitless) {
    const code = infos.get(setIdOf(identified.id))?.code;
    if (code) {
      const urls = limitlessUrls(code, identified.localId);
      if (await limitlessExists(urls.low)) {
        const detail = details.get(identified.id) ?? (await fetchDetail(identified.id));
        return {
          id: identified.id,
          ...urls,
          category: detail.category,
          trainerType: detail.trainerType,
          ...withAttacks(detail),
          source: "limitless",
        };
      }
    }
  }
  let shown: Brief | undefined = identified.image ? identified : undefined;
  if (!shown) {
    const sig = await signature(identified.id, details);
    for (const b of ordered) {
      if (!b.image || b.id === identified.id) continue;
      if ((await signature(b.id, details)) === sig) {
        shown = b;
        break;
      }
    }
  }
  if (!shown?.image) return null;
  const detail = details.get(shown.id) ?? (await fetchDetail(shown.id));
  return {
    id: shown.id,
    low: `${shown.image}/low.webp`,
    high: `${shown.image}/high.webp`,
    category: detail.category,
    trainerType: detail.trainerType,
    // The identified printing's text (a same-moves reprint's art can word it slightly differently).
    ...withAttacks(details.get(identified.id) ?? detail),
    source: "tcgdex",
  };
}

async function signature(id: string, details: Map<string, CardDetail>): Promise<string> {
  const d = details.get(id) ?? (await fetchDetail(id));
  details.set(id, d);
  return [...d.moves].sort().join("|");
}

// --- Exact printing from a TCG Live card id ----------------------------------------------------

/**
 * TCG Live id ("sv9_56", "zsv10-5_86") → TCGdex card id ("sv09-056", "sv10.5b-086"), or null if
 * the id can't be parsed. Not every id exists on TCGdex (e.g. me5-5 has no set there).
 */
export function tcgdexCardId(ptcglId: string): string | null {
  // A trailing "_ph" / "_sph" marks a foil variant of the same printing: same number, same art.
  const m = /^([a-z0-9]+(?:-[a-z0-9]+)*)_([a-z0-9]+)(?:_[a-z0-9]+)*$/i.exec(ptcglId.trim());
  if (!m) return null;
  const code = m[1]!.toLowerCase();
  const num = m[2]!;
  if (code === "zsv10-5") return `sv10.5b-${padNum(num)}`; // Black Bolt
  if (code === "rsv10-5") return `sv10.5w-${padNum(num)}`; // White Flare
  const sets = /^(sv|me)(\d+)(?:-(\d+))?$/.exec(code);
  if (sets) {
    const setId = `${sets[1]}${sets[2]!.padStart(2, "0")}${sets[3] ? `.${sets[3]}` : ""}`;
    return `${setId}-${padNum(num)}`;
  }
  // swsh / sm and older sets keep their numbers unpadded; mee, svp, sve, mep… are padded.
  return /^(swsh|sm|xy|bw|dp|pl|hgss|ex|base|ecard)/.test(code)
    ? `${code}-${num}`
    : `${code}-${padNum(num)}`;
}

const padNum = (n: string) => (/^\d+$/.test(n) ? n.padStart(3, "0") : n);

const looseName = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
function namesMatch(a: string, b: string): boolean {
  const x = looseName(a);
  const y = looseName(b);
  return x.length > 0 && y.length > 0 && (x.includes(y) || y.includes(x));
}

/** Art for one identified printing: its own, else Limitless's, else a same-moves TCGdex reprint. */
async function artFor(
  cardId: string,
  detail: CardDetail,
  name: string,
  limitless: boolean,
): Promise<CardImage | null> {
  if (detail.image) {
    return {
      id: cardId,
      low: `${detail.image}/low.webp`,
      high: `${detail.image}/high.webp`,
      category: detail.category,
      trainerType: detail.trainerType,
      ...withAttacks(detail),
      source: "tcgdex",
    };
  }
  if (limitless) {
    let code: string | null = null;
    try {
      code = (await fetchSetInfo(setIdOf(cardId))).code;
    } catch {
      // unknown set: no Limitless code
    }
    if (code) {
      const urls = limitlessUrls(code, detail.localId);
      if (await limitlessExists(urls.low)) {
        return {
          id: cardId,
          ...urls,
          category: detail.category,
          trainerType: detail.trainerType,
          ...withAttacks(detail),
          source: "limitless",
        };
      }
    }
  }
  return resolveUncached(name, [...detail.moves].sort(), limitless);
}

async function resolveById(
  name: string,
  moves: readonly string[],
  ptcglId: string,
  limitless: boolean,
): Promise<CardImage | null> {
  "use cache";
  cacheLife("days");
  let found: { id: string; detail: CardDetail } | null = null;

  // 1. The mapped id. A 404 (unmapped set, new card) or a different card falls through.
  const mapped = tcgdexCardId(ptcglId);
  if (mapped) {
    const detail = await fetchCard(mapped);
    if (detail && namesMatch(detail.name, name)) found = { id: mapped, detail };
  }

  // 2. Same-named printing with the same number (e.g. me5-5_126 is TCGdex 30th-126), newest set.
  if (!found) {
    const num = Number(ptcglId.split("_")[1]);
    if (Number.isFinite(num)) {
      const same = (await fetchBriefs(name)).filter(
        (b) => !b.image?.includes("/tcgp/") && Number(b.localId) === num,
      );
      const dated = await Promise.all(
        same.map(async (b) => {
          let date = "";
          try {
            date = (await fetchSetInfo(setIdOf(b.id))).releaseDate;
          } catch {
            // undated sorts last
          }
          return { b, date };
        }),
      );
      dated.sort((x, y) => y.date.localeCompare(x.date) || x.b.id.localeCompare(y.b.id));
      const pick = dated[0]?.b;
      const detail = pick ? await fetchCard(pick.id) : null;
      if (pick && detail) found = { id: pick.id, detail };
    }
  }

  if (!found) return resolveUncached(name, moves, limitless);
  return artFor(found.id, found.detail, name, limitless);
}

/** A lookup that couldn't finish (TCGdex down or busy after retries): ask again later. */
export const LOOKUP_FAILED = Symbol("lookup failed");

/**
 * Like resolveCardImage, but a failure is LOOKUP_FAILED rather than null, so callers can tell
 * "this card has no art" (cache it) from "TCGdex didn't answer" (don't).
 */
export async function lookupCardImage(
  name: string,
  moves: readonly string[] = [],
  ptcglId?: string,
): Promise<CardImage | null | typeof LOOKUP_FAILED> {
  try {
    const sorted = [...moves].sort();
    const limitless = limitlessFallbackEnabled();
    return ptcglId
      ? await resolveById(name, sorted, ptcglId, limitless)
      : await resolveUncached(name, sorted, limitless);
  } catch {
    return LOOKUP_FAILED;
  }
}

/**
 * The art for the card with this exact name, or null if none / on any network error. `ptcglId`
 * (TCG Live's own card id from the log) selects the exact printing; otherwise `moves` (attack and
 * Ability names used in the log) pick the right printing among same-named cards.
 */
export async function resolveCardImage(
  name: string,
  moves: readonly string[] = [],
  ptcglId?: string,
): Promise<CardImage | null> {
  const r = await lookupCardImage(name, moves, ptcglId);
  return r === LOOKUP_FAILED ? null : r;
}

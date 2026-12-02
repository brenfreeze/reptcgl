import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ cacheLife: vi.fn() }));

import {
  limitlessUrls,
  lookupCardImage,
  LOOKUP_FAILED,
  plainText,
  resolveCardImage,
  RETRY_DELAYS_MS,
  tcgdexCardId,
} from "@/lib/cards/tcgdex";

// Retries wait for real; keep them instant in tests.
RETRY_DELAYS_MS.splice(0, RETRY_DELAYS_MS.length, 0, 0);

const B = "https://assets.tcgdex.net/en";
const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

function mockApi(opts: {
  briefs: unknown;
  sets?: Record<string, { releaseDate: string; official: number; code?: string }>;
  /** Limitless image URLs that exist (HEAD → 200); everything else 404s. */
  limitless?: string[];
  category?: string;
  /** Per printing: attacks/abilities (and optional category). */
  details?: Record<string, { attacks?: string[]; abilities?: string[]; category?: string }>;
}) {
  const fetchMock = vi.fn((input: unknown, init?: RequestInit) => {
    const url = String(input);
    if (init?.method === "HEAD")
      return Promise.resolve(
        new Response(null, { status: opts.limitless?.includes(url) ? 200 : 404 }),
      );
    if (url.includes("/cards?name=")) return json(opts.briefs);
    const set = url.match(/\/sets\/([^/?]+)$/);
    if (set) {
      const s = opts.sets?.[decodeURIComponent(set[1]!)];
      return s
        ? json({
            releaseDate: s.releaseDate,
            cardCount: { official: s.official },
            ...(s.code ? { abbreviation: { official: s.code } } : {}),
          })
        : json({}, 404);
    }
    const card = url.match(/\/cards\/([^?]+)$/);
    if (card) {
      const d = opts.details?.[decodeURIComponent(card[1]!)];
      return json({
        category: d?.category ?? opts.category ?? "Pokemon",
        attacks: (d?.attacks ?? []).map((name) => ({ name })),
        abilities: (d?.abilities ?? []).map((name) => ({ name })),
      });
    }
    return json({}, 404);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

beforeEach(() => vi.unstubAllGlobals());
afterEach(() => vi.unstubAllGlobals());

describe("resolveCardImage", () => {
  const sets = {
    sv01: { releaseDate: "2023-03-31", official: 198 },
    "sv03.5": { releaseDate: "2023-09-22", official: 165 },
  };

  it("prefers the newest set, then a regular print over a secret rare", async () => {
    mockApi({
      briefs: [
        { id: "sv01-010", localId: "010", name: "X", image: `${B}/sv/sv01/010` },
        { id: "sv03.5-199", localId: "199", name: "X", image: `${B}/sv/sv03.5/199` },
        { id: "sv03.5-006", localId: "006", name: "X", image: `${B}/sv/sv03.5/006` },
      ],
      sets,
      category: "Pokemon",
    });
    expect(await resolveCardImage("X")).toEqual({
      id: "sv03.5-006",
      low: `${B}/sv/sv03.5/006/low.webp`,
      high: `${B}/sv/sv03.5/006/high.webp`,
      category: "Pokemon",
      trainerType: null,
      source: "tcgdex",
    });
  });

  it("an older regular print beats a newer set's secret rare", async () => {
    mockApi({
      briefs: [
        { id: "sv01-010", localId: "010", name: "X", image: `${B}/sv/sv01/010` },
        { id: "sv03.5-199", localId: "199", name: "X", image: `${B}/sv/sv03.5/199` },
      ],
      sets,
    });
    expect((await resolveCardImage("X"))?.id).toBe("sv01-010");
  });

  it("excludes tcgp cards and briefs without an image", async () => {
    mockApi({
      briefs: [
        { id: "A1-001", localId: "001", name: "X", image: `${B}/tcgp/A1/001` },
        { id: "sv01-001", localId: "001", name: "X" },
        { id: "sv01-050", localId: "050", name: "X", image: `${B}/sv/sv01/050` },
      ],
      sets,
      category: "Trainer",
    });
    const r = await resolveCardImage("X");
    expect(r?.id).toBe("sv01-050");
    expect(r?.category).toBe("Trainer");
  });

  it("returns null for empty results and only-tcgp results", async () => {
    mockApi({ briefs: [] });
    expect(await resolveCardImage("Nope")).toBeNull();
    mockApi({ briefs: [{ id: "A1-001", localId: "001", name: "X", image: `${B}/tcgp/A1/001` }] });
    expect(await resolveCardImage("Nope")).toBeNull();
  });

  it("returns null on network error and HTTP error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new Error("offline"))),
    );
    expect(await resolveCardImage("X")).toBeNull();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => json({}, 500)),
    );
    expect(await resolveCardImage("X")).toBeNull();
  });

  it("keeps the printing with a null category when detail lacks it", async () => {
    mockApi({
      briefs: [{ id: "sv01-001", localId: "001", name: "X", image: `${B}/sv/sv01/001` }],
      sets,
      category: "Weird",
    });
    expect((await resolveCardImage("X"))?.category).toBeNull();
  });

  describe("identifying the printing from the moves used in the log", () => {
    // Modeled on real TCGdex data: four different cards are named Thundurus; the newest
    // (Delta Reign, me06) has no image yet. Black Bolt and Emerging Powers are the same card.
    const thundurus = {
      briefs: [
        { id: "me06-035", localId: "035", name: "Thundurus" }, // no image yet
        { id: "sv10.5b-033", localId: "033", name: "Thundurus", image: `${B}/sv/sv10.5b/033` },
        { id: "bw2-35", localId: "35", name: "Thundurus", image: `${B}/bw/bw2/35` },
        { id: "sv03-070", localId: "070", name: "Thundurus", image: `${B}/sv/sv03/070` },
      ],
      sets: {
        me06: { releaseDate: "2026-11-06", official: 103 },
        "sv10.5b": { releaseDate: "2025-07-18", official: 86 },
        bw2: { releaseDate: "2011-08-31", official: 98 },
        sv03: { releaseDate: "2023-08-11", official: 197 },
      },
      details: {
        "me06-035": { abilities: ["Incarnate Solidarity"], attacks: ["Thunderous Edge"] },
        "sv10.5b-033": { attacks: ["Charge", "Disaster Volt"] },
        "bw2-35": { attacks: ["Charge", "Disaster Volt"] },
        "sv03-070": { abilities: ["Adverse Weather"], attacks: ["Gigantic Bolt"] },
      },
    };

    it("never shows a different same-named card: the matched printing has no art → null", async () => {
      mockApi(thundurus);
      expect(await resolveCardImage("Thundurus", ["Thunderous Edge"])).toBeNull();
    });

    it("picks the printing whose moves match (case-insensitive)", async () => {
      mockApi(thundurus);
      expect((await resolveCardImage("Thundurus", ["adverse weather"]))?.id).toBe("sv03-070");
    });

    it("uses a reprint's art when the matched printing has none", async () => {
      mockApi({
        ...thundurus,
        briefs: [
          { id: "svp-209", localId: "209", name: "Thundurus" }, // newest, no image
          ...thundurus.briefs.slice(1),
        ],
        sets: { ...thundurus.sets, svp: { releaseDate: "2026-01-01", official: 300 } },
        details: { ...thundurus.details, "svp-209": { attacks: ["Charge", "Disaster Volt"] } },
      });
      expect((await resolveCardImage("Thundurus", ["Disaster Volt"]))?.id).toBe("sv10.5b-033");
    });

    it("moves that match nothing fall back to the usual preference", async () => {
      mockApi(thundurus);
      expect((await resolveCardImage("Thundurus", ["Not A Move"]))?.id).toBeUndefined(); // newest has no art
    });

    it("Trainers: the newest printing without art falls back to an older printing's art", async () => {
      mockApi({
        briefs: [
          { id: "me06-090", localId: "090", name: "Iono" },
          { id: "sv02-185", localId: "185", name: "Iono", image: `${B}/sv/sv02/185` },
        ],
        sets: {
          me06: { releaseDate: "2026-11-06", official: 103 },
          sv02: { releaseDate: "2023-06-09", official: 193 },
        },
        category: "Trainer",
      });
      expect(await resolveCardImage("Iono")).toMatchObject({ id: "sv02-185", category: "Trainer" });
    });
  });

  describe("Limitless fallback for art TCGdex doesn't have yet", () => {
    const L = "https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/tpci";
    const dlr = {
      briefs: [
        { id: "me06-035", localId: "035", name: "Thundurus" }, // Delta Reign: no TCGdex image
        { id: "sv10.5b-033", localId: "033", name: "Thundurus", image: `${B}/sv/sv10.5b/033` },
      ],
      sets: {
        me06: { releaseDate: "2026-11-06", official: 103, code: "DLR" },
        "sv10.5b": { releaseDate: "2025-07-18", official: 86, code: "BLK" },
      },
      details: {
        "me06-035": { abilities: ["Incarnate Solidarity"], attacks: ["Thunderous Edge"] },
        "sv10.5b-033": { attacks: ["Charge", "Disaster Volt"] },
      },
      limitless: [`${L}/DLR/DLR_035_R_EN_SM.png`],
    };
    afterEach(() => vi.unstubAllEnvs());

    it("shows the exact printing from Limitless when TCGdex has no art", async () => {
      mockApi(dlr);
      expect(await resolveCardImage("Thundurus", ["Thunderous Edge"])).toEqual({
        id: "me06-035",
        low: `${L}/DLR/DLR_035_R_EN_SM.png`,
        high: `${L}/DLR/DLR_035_R_EN_LG.png`,
        category: "Pokemon",
        trainerType: null,
        source: "limitless",
      });
    });

    it("is skipped when switched off, and when Limitless doesn't have the card", async () => {
      vi.stubEnv("CARD_IMAGES_LIMITLESS", "0");
      mockApi(dlr);
      expect(await resolveCardImage("Thundurus", ["Thunderous Edge"])).toBeNull();
      vi.unstubAllEnvs();
      mockApi({ ...dlr, limitless: [] });
      expect(await resolveCardImage("Thundurus", ["Thunderous Edge"])).toBeNull();
    });

    it("never replaces TCGdex art that exists", async () => {
      const fetchMock = mockApi(dlr);
      expect((await resolveCardImage("Thundurus", ["Disaster Volt"]))?.source).toBe("tcgdex");
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === "HEAD")).toBe(false);
    });

    it("pads numeric card numbers to 3 digits", () => {
      expect(limitlessUrls("DLR", "35").low).toBe(`${L}/DLR/DLR_035_R_EN_SM.png`);
      expect(limitlessUrls("SVP", "209").high).toBe(`${L}/SVP/SVP_209_R_EN_LG.png`);
      expect(limitlessUrls("BRS", "TG01").low).toBe(`${L}/BRS/BRS_TG01_R_EN_SM.png`);
    });
  });
});

describe("tcgdexCardId", () => {
  it.each([
    ["sv9_56", "sv09-056"],
    ["sv10_143", "sv10-143"],
    ["sv6-5_61", "sv06.5-061"],
    ["sv5_162", "sv05-162"],
    ["me1_114", "me01-114"],
    ["me2-5_216", "me02.5-216"],
    ["me6_85", "me06-085"],
    ["zsv10-5_86", "sv10.5b-086"],
    ["rsv10-5_80", "sv10.5w-080"],
    ["mee_4", "mee-004"],
    ["svp_5", "svp-005"],
    ["swsh1_5", "swsh1-5"],
    ["sm1_5", "sm1-5"],
    // Foil variants keep the printing's number.
    ["me2-5_203_ph", "me02.5-203"],
    ["zsv10-5_84_sph", "sv10.5b-084"],
  ])("%s -> %s", (ptcgl, tcgdex) => {
    expect(tcgdexCardId(ptcgl)).toBe(tcgdex);
  });

  it.each(["", "garbage", "sv9", "_5", "sv9_", "sv 9_5"])("%j -> null", (bad) => {
    expect(tcgdexCardId(bad)).toBeNull();
  });
});

describe("resolveCardImage with a TCG Live id", () => {
  type Card = { name: string; localId: string; image?: string; attacks?: string[] };
  /** Cards by TCGdex id; anything else 404s. */
  function mockById(opts: {
    cards: Record<string, Card>;
    briefs?: unknown;
    sets?: Record<string, { releaseDate: string; official: number; code?: string }>;
    limitless?: string[];
  }) {
    const fetchMock = vi.fn((input: unknown, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === "HEAD")
        return Promise.resolve(
          new Response(null, { status: opts.limitless?.includes(url) ? 200 : 404 }),
        );
      if (url.includes("/cards?name=")) return json(opts.briefs ?? []);
      const set = url.match(/\/sets\/([^/?]+)$/);
      if (set) {
        const s = opts.sets?.[decodeURIComponent(set[1]!)];
        return s
          ? json({
              releaseDate: s.releaseDate,
              cardCount: { official: s.official },
              ...(s.code ? { abbreviation: { official: s.code } } : {}),
            })
          : json({}, 404);
      }
      const card = url.match(/\/cards\/([^?]+)$/);
      const c = card && opts.cards[decodeURIComponent(card[1]!)];
      if (!c) return json({}, 404);
      return json({
        category: "Pokemon",
        name: c.name,
        localId: c.localId,
        ...(c.image ? { image: c.image } : {}),
        attacks: (c.attacks ?? []).map((name) => ({ name })),
      });
    });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  it("returns the exact printing, not the newest same-named card", async () => {
    mockById({
      cards: {
        "sv09-056": { name: "Lillie's Clefairy ex", localId: "056", image: `${B}/sv/sv09/056` },
      },
      briefs: [
        { id: "sv10-001", localId: "001", name: "Lillie's Clefairy ex", image: `${B}/sv/sv10/001` },
      ],
    });
    expect(await resolveCardImage("Lillie's Clefairy ex", [], "sv9_56")).toEqual({
      id: "sv09-056",
      low: `${B}/sv/sv09/056/low.webp`,
      high: `${B}/sv/sv09/056/high.webp`,
      category: "Pokemon",
      trainerType: null,
      source: "tcgdex",
    });
  });

  it("accepts a log name that contains the TCGdex name (Basic Lightning Energy)", async () => {
    mockById({
      cards: { "mee-004": { name: "Lightning Energy", localId: "004", image: `${B}/me/mee/004` } },
    });
    expect((await resolveCardImage("Basic Lightning Energy", [], "mee_4"))?.id).toBe("mee-004");
  });

  it("rejects the id when the card's name differs, falling back to name + moves", async () => {
    mockById({
      cards: {
        "sv09-056": { name: "Pikachu", localId: "056", image: `${B}/sv/sv09/056` },
        "sv01-010": { name: "Iono", localId: "010", image: `${B}/sv/sv01/010` },
      },
      briefs: [{ id: "sv01-010", localId: "010", name: "Iono", image: `${B}/sv/sv01/010` }],
      sets: { sv01: { releaseDate: "2023-03-31", official: 198 } },
    });
    expect((await resolveCardImage("Iono", [], "sv9_56"))?.id).toBe("sv01-010");
  });

  it("on a 404 uses the same-named printing with that number (me5-5_126 -> 30th-126)", async () => {
    mockById({
      cards: { "30th-126": { name: "Poké Pad", localId: "126", image: `${B}/30th/126` } },
      briefs: [
        { id: "sv01-010", localId: "010", name: "Poké Pad", image: `${B}/sv/sv01/010` },
        { id: "30th-126", localId: "126", name: "Poké Pad", image: `${B}/30th/126` },
      ],
      sets: {
        sv01: { releaseDate: "2023-03-31", official: 198 },
        "30th": { releaseDate: "2026-09-01", official: 200 },
      },
    });
    expect((await resolveCardImage("Poké Pad", [], "me5-5_126"))?.id).toBe("30th-126");
  });

  it("prefers the newest set when several printings share the number", async () => {
    mockById({
      cards: {
        "a-126": { name: "X", localId: "126", image: `${B}/a/126` },
        "b-126": { name: "X", localId: "126", image: `${B}/b/126` },
      },
      briefs: [
        { id: "a-126", localId: "126", name: "X", image: `${B}/a/126` },
        { id: "b-126", localId: "126", name: "X", image: `${B}/b/126` },
      ],
      sets: {
        a: { releaseDate: "2020-01-01", official: 1 },
        b: { releaseDate: "2024-01-01", official: 1 },
      },
    });
    expect((await resolveCardImage("X", [], "zzz_126"))?.id).toBe("b-126");
  });

  it("falls back to name + moves when the id matches nothing", async () => {
    mockById({
      cards: { "sv01-010": { name: "X", localId: "010", image: `${B}/sv/sv01/010` } },
      briefs: [{ id: "sv01-010", localId: "010", name: "X", image: `${B}/sv/sv01/010` }],
      sets: { sv01: { releaseDate: "2023-03-31", official: 198 } },
    });
    expect((await resolveCardImage("X", [], "nope1_999"))?.id).toBe("sv01-010");
  });

  describe("an imageless printing", () => {
    const cards = { "me06-085": { name: "Tornadus", localId: "085" } };
    const sets = { me06: { releaseDate: "2026-11-06", official: 103, code: "DLR" } };
    const urls = limitlessUrls("DLR", "085");

    it("uses the exact Limitless printing when enabled", async () => {
      vi.stubEnv("CARD_IMAGES_LIMITLESS", "1");
      mockById({ cards, sets, limitless: [urls.low] });
      expect(await resolveCardImage("Tornadus", [], "me6_85")).toEqual({
        id: "me06-085",
        ...urls,
        category: "Pokemon",
        trainerType: null,
        source: "limitless",
      });
      vi.unstubAllEnvs();
    });

    it("never shows a different card when Limitless is off", async () => {
      vi.stubEnv("CARD_IMAGES_LIMITLESS", "0");
      mockById({
        cards,
        sets,
        limitless: [urls.low],
        briefs: [{ id: "sv03-070", localId: "070", name: "Tornadus", image: `${B}/sv/sv03/070` }],
      });
      // No attacks known for me06-085, so no printing shares its (empty) signature with a reprint
      // that has moves; the only brief has none either, so it is the same card as far as we know.
      const r = await resolveCardImage("Tornadus", [], "me6_85");
      expect(r?.source).not.toBe("limitless");
      vi.unstubAllEnvs();
    });
  });

  it("returns null instead of throwing on a server error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => json({}, 500)),
    );
    expect(await resolveCardImage("X", [], "sv9_56")).toBeNull();
  });
});

describe("TCGdex busy (503): retries, and a failure isn't 'no art'", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("retries a 503 and resolves the card", async () => {
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn((input: unknown) => {
        const url = String(input);
        if (url.includes("/cards?name=")) {
          calls++;
          return calls === 1
            ? json({}, 503)
            : json([{ id: "sv1-1", localId: "1", name: "Busy", image: `${B}/sv/sv1/1` }]);
        }
        if (url.includes("/cards/sv1-1"))
          return json({ id: "sv1-1", name: "Busy", category: "Trainer" });
        if (url.includes("/sets/"))
          return json({ releaseDate: "2023-03-31", cardCount: { official: 198 } });
        return json({}, 404);
      }),
    );
    const img = await resolveCardImage("Busy");
    expect(img?.low).toBe(`${B}/sv/sv1/1/low.webp`);
    expect(calls).toBe(2);
  });

  it("gives up after the retries: LOOKUP_FAILED (resolveCardImage still null)", async () => {
    const f = vi.fn(() => json({}, 503));
    vi.stubGlobal("fetch", f);
    expect(await lookupCardImage("Down")).toBe(LOOKUP_FAILED);
    expect(f).toHaveBeenCalledTimes(RETRY_DELAYS_MS.length + 1);
    expect(await resolveCardImage("Down")).toBeNull();
  });

  it("doesn't retry a 404, and a card with no art is null, not a failure", async () => {
    const f = vi.fn((input: unknown) =>
      String(input).includes("/cards?name=") ? json([]) : json({}, 404),
    );
    vi.stubGlobal("fetch", f);
    expect(await lookupCardImage("Nothing", [], "sv9_56")).toBeNull();
    const byId = f.mock.calls.filter(([u]) => String(u).includes("/cards/sv09-056"));
    expect(byId).toHaveLength(1);
  });
});

describe("plainText (attack effects)", () => {
  it("keeps the words of TCGdex's Energy-symbol markup", () => {
    expect(
      plainText(
        'This attack does 50 damage for each <span class="energy-symbol Fire" title="Fire">Fire</span> Energy.',
      ),
    ).toBe("This attack does 50 damage for each Fire Energy.");
    expect(plainText("Plain &amp; simple")).toBe("Plain & simple");
  });
});

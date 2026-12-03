// Link-preview images (Open Graph / Twitter, 1200×630), rendered with next/og (Satori: flexbox
// only, every element with several children needs display: flex).
//
// The match image puts each player's best performing card on their half of a slanted split, with
// "VS" between them. Unlike the rest of the app, this fetches card art on the server and draws it
// into a new image served from our domain: the one exception to "card art is never downloaded or
// re-hosted" (CLAUDE.md), made for link previews.
//
// Served as JPEG (~150 KB; the PNG next/og makes is ~750 KB): Messenger and WhatsApp drop previews
// whose image is large or slow, while Facebook posts tolerate them.
import jpeg from "jpeg-js";
import { ImageResponse } from "next/og";
import { PNG } from "pngjs";
import type { ShareSummary, SummaryCard } from "./summary";

export const OG_SIZE = { width: 1200, height: 630 };

const P1 = "#2a60ac";
const P2 = "#ae3c2a";
const INK = "#f3f5f0";
const MUTED = "#a9b5ad";
const GOLD = "#f2c14e";
const CARD_W = 300;
const CARD_H = Math.round((CARD_W * 88) / 63);

// --- Assets ----------------------------------------------------------------------------------

let fontPromise: Promise<ArrayBuffer | null> | null = null;
/** Saira Condensed Bold (the app's display face) from Google Fonts, or null (default font). */
function displayFont(): Promise<ArrayBuffer | null> {
  fontPromise ??= (async () => {
    try {
      // Without a browser user agent Google Fonts serves TrueType, which Satori reads.
      const css = await fetch("https://fonts.googleapis.com/css2?family=Saira+Condensed:wght@700", {
        signal: AbortSignal.timeout(5000),
      }).then((r) => r.text());
      const url = /src:\s*url\(([^)]+)\)\s*format\('(?:truetype|opentype)'\)/.exec(css)?.[1];
      if (!url) return null;
      const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
      return res.ok ? await res.arrayBuffer() : null;
    } catch {
      return null;
    }
  })();
  return fontPromise.then((f) => {
    if (!f) fontPromise = null; // try again next time
    return f;
  });
}

/** Card art as bytes (a slow or failed fetch must not fail the whole image), or null. */
async function artBytes(url: string | null): Promise<ArrayBuffer | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    return res.ok ? await res.arrayBuffer() : null;
  } catch {
    return null;
  }
}

/** next/og's PNG re-encoded as JPEG. The image is opaque, so dropping alpha changes nothing. */
export function pngToJpeg(png: ArrayBuffer | Uint8Array, quality = 82): Uint8Array {
  const { data, width, height } = PNG.sync.read(Buffer.from(png as ArrayBuffer));
  return new Uint8Array(jpeg.encode({ data, width, height }, quality).data);
}

async function render(node: React.ReactElement): Promise<Uint8Array> {
  const font = await displayFont();
  const png = await new ImageResponse(node, {
    ...OG_SIZE,
    ...(font ? { fonts: [{ name: "Saira", data: font, weight: 700, style: "normal" }] } : {}),
  }).arrayBuffer();
  return pngToJpeg(png);
}

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// --- Pieces ----------------------------------------------------------------------------------

/** The slanted split: player 1's colour on the left, player 2's on the right, a dark seam. */
const split = `linear-gradient(104deg, ${P1} 0%, #16304f 48.6%, #0b100d 48.6%, #0b100d 51.4%, #4a1a12 51.4%, ${P2} 100%)`;

function Card({
  card,
  art,
  tilt,
}: {
  card: SummaryCard | null;
  art: ArrayBuffer | null;
  tilt: number;
}) {
  return (
    <div
      style={{
        display: "flex",
        width: CARD_W,
        height: CARD_H,
        borderRadius: 16,
        overflow: "hidden",
        transform: `rotate(${tilt}deg)`,
        boxShadow: "0 24px 60px rgba(0,0,0,0.55)",
        border: "3px solid rgba(255,255,255,0.85)",
        background: "#1b241f",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {art ? (
        // eslint-disable-next-line @next/next/no-img-element -- Satori draws plain <img>
        <img
          // @ts-expect-error Satori accepts ArrayBuffer for <img src> at runtime
          src={art}
          width={CARD_W}
          height={CARD_H}
          alt=""
          style={{ objectFit: "cover" }}
        />
      ) : (
        <div
          style={{ display: "flex", padding: 24, fontSize: 40, color: INK, textAlign: "center" }}
        >
          {card?.pokemon ?? "?"}
        </div>
      )}
    </div>
  );
}

function Name({
  card,
  player,
  won,
  align,
}: {
  card: SummaryCard | null;
  player: string;
  won: boolean;
  align: "flex-start" | "flex-end";
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: align, gap: 2 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        {won && align === "flex-end" ? <Winner /> : null}
        <div style={{ display: "flex", fontSize: 46, color: INK, lineHeight: 1 }}>
          {cut(player, 18)}
        </div>
        {won && align === "flex-start" ? <Winner /> : null}
      </div>
      {card ? (
        <div style={{ display: "flex", fontSize: 22, color: MUTED, fontFamily: "sans-serif" }}>
          {cut(`${card.pokemon} · ${card.line}`, 52)}
        </div>
      ) : null}
    </div>
  );
}

function Winner() {
  return (
    <div
      style={{
        display: "flex",
        padding: "4px 12px",
        borderRadius: 8,
        background: GOLD,
        color: "#1a1405",
        fontSize: 22,
        transform: "skewX(-12deg)",
      }}
    >
      WINNER
    </div>
  );
}

function Vs() {
  return (
    <div
      style={{
        display: "flex",
        position: "absolute",
        left: 600 - 95,
        top: 205,
        width: 190,
        height: 150,
        alignItems: "center",
        justifyContent: "center",
        background: GOLD,
        transform: "skewX(-14deg)",
        boxShadow: "0 18px 50px rgba(0,0,0,0.6)",
        border: "4px solid #0b100d",
      }}
    >
      <div
        style={{
          display: "flex",
          fontSize: 120,
          color: "#0b100d",
          lineHeight: 1,
          letterSpacing: -2,
        }}
      >
        VS
      </div>
    </div>
  );
}

function Brand() {
  return (
    <div
      style={{
        display: "flex",
        position: "absolute",
        top: 26,
        left: 0,
        right: 0,
        justifyContent: "center",
        fontSize: 30,
        color: INK,
        letterSpacing: 1,
      }}
    >
      reptcgl
    </div>
  );
}

// --- Images ----------------------------------------------------------------------------------

/**
 * A stored replay: both best performing cards, slanted apart, "VS" in the middle. `complete` is
 * false when a card's art was missing or didn't load (worth drawing again later).
 */
export async function matchImage(
  s: ShareSummary,
): Promise<{ jpeg: Uint8Array; complete: boolean }> {
  const [a, b] = await Promise.all(s.best.map((c) => artBytes(c?.art ?? null)));
  const complete = s.best.every((c, i) => !c || (i === 0 ? a : b));
  const [p1, p2] = s.players;
  const jpeg = await render(
    <div
      style={{
        display: "flex",
        position: "relative",
        width: "100%",
        height: "100%",
        background: split,
        fontFamily: "Saira, sans-serif",
      }}
    >
      <Brand />
      <div style={{ display: "flex", position: "absolute", left: 150, top: 70 }}>
        <Card card={s.best[0]} art={a ?? null} tilt={-7} />
      </div>
      <div style={{ display: "flex", position: "absolute", right: 150, top: 70 }}>
        <Card card={s.best[1]} art={b ?? null} tilt={7} />
      </div>
      <Vs />
      <div style={{ display: "flex", position: "absolute", left: 48, bottom: 30 }}>
        <Name card={s.best[0]} player={p1} won={s.winner === p1} align="flex-start" />
      </div>
      <div style={{ display: "flex", position: "absolute", right: 48, bottom: 30 }}>
        <Name card={s.best[1]} player={p2} won={s.winner === p2} align="flex-end" />
      </div>
    </div>,
  );
  return { jpeg, complete };
}

/** The site (home page, and a replay that doesn't exist). */
export function siteImage(): Promise<Uint8Array> {
  return render(
    <div
      style={{
        display: "flex",
        position: "relative",
        width: "100%",
        height: "100%",
        background: split,
        fontFamily: "Saira, sans-serif",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          padding: "36px 64px",
          background: "#0b100d",
          transform: "skewX(-10deg)",
          border: `4px solid ${GOLD}`,
          boxShadow: "0 24px 60px rgba(0,0,0,0.55)",
        }}
      >
        <div style={{ display: "flex", fontSize: 150, color: INK, lineHeight: 1 }}>reptcgl</div>
        <div style={{ display: "flex", fontSize: 38, color: GOLD, marginTop: 8 }}>
          Replay your Pokémon TCG Live matches
        </div>
      </div>
    </div>,
  );
}

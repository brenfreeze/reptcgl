// A stored replay, read for the /r/<id> page, its metadata and its share image (server only).
import { cacheLife } from "next/cache";
import { bestCardLine } from "@/components/replay/view";
import { collectCardHints } from "@/lib/cards/collect";
import { resolveCardImage } from "@/lib/cards/tcgdex";
import type { CardImage } from "@/lib/cards/types";
import { gameStats, isParseError, parseReplay, type PlayerId } from "@/lib/replay";
import { readShare } from "./store";

/** A stored log never changes, so a found one is cached for good; a miss only briefly. */
export async function sharedLog(id: string): Promise<string | null> {
  "use cache";
  const text = await readShare(id); // throws on a database error: never cached
  if (text === null) cacheLife("minutes");
  else cacheLife("max");
  return text;
}

export interface SummaryCard {
  player: PlayerId;
  pokemon: string;
  /** "6 Prize cards · 3 KOs · 470 damage" */
  line: string;
  /** JPEG/PNG art for the share image (see jpegArt), or null. */
  art: string | null;
}

export interface ShareSummary {
  players: [PlayerId, PlayerId];
  winner: PlayerId | null;
  turns: number;
  /** Best performing card per player, in `players` order. */
  best: [SummaryCard | null, SummaryCard | null];
}

/**
 * The image renderer (Satori) reads PNG and JPEG, not WebP. TCGdex serves the same art as .jpg
 * (~120 KB, against ~300 KB as .png), which keeps the preview quick to draw.
 */
export const jpegArt = (img: CardImage): string =>
  img.source === "tcgdex" ? img.high.replace(/\.webp$/, ".jpg") : img.high;

/** Players, result and best cards of a stored replay; null when there is none. */
export async function shareSummary(id: string): Promise<ShareSummary | null> {
  "use cache";
  const text = await sharedLog(id);
  const replay = text === null ? null : parseReplay(text);
  if (!replay || isParseError(replay)) {
    cacheLife("minutes");
    return null;
  }
  const stats = gameStats(replay);
  const hints = collectCardHints(replay);
  const best = await Promise.all(
    stats.best.map(async (b): Promise<SummaryCard | null> => {
      if (!b) return null;
      const img = await resolveCardImage(
        b.pokemon,
        hints[b.pokemon] ?? [],
        replay.cardIds[b.pokemon]?.[0],
      );
      return {
        player: b.player,
        pokemon: b.pokemon,
        line: bestCardLine(b),
        art: img && jpegArt(img),
      };
    }),
  );
  // Days, like the card lookups it uses; hours while a card has no art, since TCGdex images new
  // sets a while after release (and its regional servers catch up at different times).
  if (best.every((b) => !b || b.art)) cacheLife("days");
  else cacheLife("hours");
  return {
    players: replay.players,
    winner: stats.winner,
    turns: stats.totalTurns,
    best: [best[0] ?? null, best[1] ?? null],
  };
}

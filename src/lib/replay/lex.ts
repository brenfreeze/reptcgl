import type { CardRef, Line } from "./types";

export const BULLET = /^[•\-*◦·–▪]+\s*/;

/**
 * A TCG Live card id written before a card name when IDs are enabled: "(sv9_56) Lillie's Clefairy
 * ex". Foil variants add a suffix: "(me2-5_203_ph)", "(zsv10-5_84_sph)".
 */
export const CARD_REF = /\(([a-z0-9]+(?:-[a-z0-9]+)*(?:_[a-z0-9]+)+)\)\s+(?=\S)/gi;

/** Removes card ids from a line, recording where each named card now starts. */
export function stripCardRefs(text: string): { text: string; refs: CardRef[] } {
  const refs: CardRef[] = [];
  let removed = 0;
  const out = text.replace(CARD_REF, (m: string, id: string, offset: number) => {
    refs.push({ id: id.toLowerCase(), at: offset - removed });
    removed += m.length;
    return "";
  });
  return { text: out, refs };
}

/**
 * Splits raw TCG Live log text into non-empty lines with a nesting depth.
 * Leading whitespace: tab = 3 spaces, NBSP counts as 1 (each ~3 columns -> one depth level).
 * A leading bullet glyph adds one level. Depth is capped at 3.
 * lineNo is the 1-based line index in the normalized text, so skipped lines still count.
 */
export function lex(text: string): Line[] {
  const items: Line[] = [];
  const lines = String(text).replace(/\r\n?/g, "\n").split("\n");
  lines.forEach((raw, index) => {
    const lineNo = index + 1;
    const trimmed = raw.trim();
    if (!trimmed) return;
    const leadMatch = raw.match(/^[ \t\u00a0]*/);
    const lead = (leadMatch?.[0] ?? "").replace(/\t/g, "   ").length;
    const bullet = BULLET.test(trimmed);
    // TCG Live mixes curly and straight apostrophes ("PedroMZFC’s Riolu"); patterns expect straight.
    const t = trimmed
      .replace(BULLET, "")
      .trim()
      .replace(/[\u2018\u2019]/g, "'");
    if (!t) return;
    // Patterns match plain names; the ids only feed the card-image lookup (Replay.cardIds).
    const { text, refs } = stripCardRefs(t);
    const base = lead ? Math.max(1, Math.round(lead / 3)) : 0;
    items.push({
      text,
      depth: Math.min(3, base + (bullet ? 1 : 0)),
      lineNo,
      ...(refs.length ? { refs } : {}),
    });
  });
  return items;
}

export default lex;

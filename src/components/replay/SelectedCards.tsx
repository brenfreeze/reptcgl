"use client";

import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { usePlayback } from "@/stores/playback";
import type { PlayerId } from "@/lib/replay";
import { CardArt } from "./CardArt";
import { usePreviewTrigger } from "./CardPreview";
import { selectedCards, type SelectedCard } from "./view";
import s from "./Table.module.css";
import b from "./Board.module.css";

/** Picked-card width as a share of the anchor's: the played Trainer (1.45× an Active) or a tile. */
const PICK_SCALE_TRAINER = 0.5;
const PICK_SCALE_ABILITY = 0.7;

interface Geo {
  cx: number;
  top: number;
  w: number;
  h: number;
  maxW: number;
}

interface PickProps {
  card: SelectedCard;
  left: number;
  width: number;
  geo: Geo;
  z: number;
  /** Position in the fan: staggers the draw animation. */
  i: number;
}

function Pick({ card, left, width, geo, z, i }: PickProps) {
  const { className: trig, ...preview } = usePreviewTrigger(card.name, "Picked card");
  const label = card.name ?? "Face-down card";
  // Over the anchor's lower part, hanging a third of the picked card below its bottom edge.
  const dy = geo.h - ((width * 88) / 63) * (2 / 3);
  return (
    <div
      {...preview}
      className={[trig, s.pick].filter(Boolean).join(" ")}
      style={
        {
          left,
          top: geo.top + dy,
          width,
          zIndex: z,
          "--dy": `${dy}px`,
          "--i": i,
        } as React.CSSProperties
      }
      data-kind={card.kind}
      title={
        card.kind === "discarded"
          ? `${label} (discarded)`
          : card.kind === "attached"
            ? `${label} (attached to ${card.to ?? "a Pokémon"})`
            : label
      }
    >
      <span className={s.pickBox}>
        {card.name ? (
          <CardArt
            name={card.name}
            size="tile"
            fill
            fallback={
              <span className={s.fb}>
                <span className={s.fbName}>{card.name}</span>
              </span>
            }
          />
        ) : (
          <span className={`${b.back} ${s.pickBack}`} aria-hidden="true" />
        )}
        {card.kind === "discarded" ? (
          // Top-left: the only corner of a fanned card the next card never covers.
          <span className={s.pickTag} aria-hidden="true">
            <svg viewBox="0 0 16 16" width="100%" height="100%" fill="currentColor">
              <path d="M6 1h4l.5 1H14v2H2V2h3.5L6 1Zm-3 4h10l-.8 9.2a1 1 0 0 1-1 .8H4.8a1 1 0 0 1-1-.8L3 5Zm3 2v6h1.2V7H6Zm2.8 0v6H10V7H8.8Z" />
            </svg>
          </span>
        ) : card.kind === "attached" ? (
          // Same corner as the discard chip: attached straight from the deck to a Pokémon.
          <span className={`${s.pickTag} ${s.pickTagAttach}`} aria-hidden="true">
            <svg viewBox="0 0 16 16" width="100%" height="100%" fill="currentColor">
              <path d="M7 2h2v5h5v2H9v5H7V9H2V7h5Z" />
            </svg>
          </span>
        ) : null}
      </span>
    </div>
  );
}

/** Cards picked by the Trainer / Ability on this line, fanned under the card that asked (out of flow). */
export function SelectedCards({ player }: { player: PlayerId }) {
  const replay = usePlayback((st) => st.replay);
  const cursor = usePlayback((st) => st.cursor);
  const sel = useMemo(() => (replay ? selectedCards(replay, cursor) : null), [replay, cursor]);
  const mine =
    sel &&
    sel.cards.length > 0 &&
    (sel.anchor.kind === "trainer" ? sel.anchor.player : sel.anchor.owner) === player
      ? sel
      : null;
  const rootRef = useRef<HTMLDivElement>(null);
  const [geo, setGeo] = useState<Geo | null>(null);
  const anchor = mine?.anchor;
  const selector = !anchor
    ? null
    : anchor.kind === "trainer"
      ? '[data-testid="played-trainer"]'
      : `[data-testid="pokemon"][data-uid="${anchor.uid}"]`;

  const measure = useCallback(() => {
    const root = rootRef.current;
    const el = selector ? root?.parentElement?.querySelector<HTMLElement>(selector) : null;
    if (!root || !el) {
      setGeo(null);
      return;
    }
    // Centre from the (possibly animating/tilted) rect; size from the layout box.
    const r = el.getBoundingClientRect();
    const o = root.getBoundingClientRect();
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const next = {
      cx: r.left + r.width / 2 - o.left,
      top: r.top + r.height / 2 - o.top - h / 2,
      w,
      h,
      maxW: o.width,
    };
    setGeo((g) =>
      g && Object.values(g).every((v, i) => Math.abs(v - Object.values(next)[i]!) < 0.5) ? g : next,
    );
  }, [selector]);

  useLayoutEffect(() => {
    const host = rootRef.current?.parentElement;
    if (!selector || !host) return;
    measure();
    const t = setTimeout(measure, 400); // after the played card's entrance animation
    const ro = new ResizeObserver(measure);
    ro.observe(host);
    host.addEventListener("scroll", measure, true);
    host.addEventListener("animationend", measure, true);
    window.addEventListener("resize", measure);
    return () => {
      clearTimeout(t);
      ro.disconnect();
      host.removeEventListener("scroll", measure, true);
      host.removeEventListener("animationend", measure, true);
      window.removeEventListener("resize", measure);
    };
  }, [selector, measure, cursor]);

  const cards = mine?.cards ?? [];
  const n = cards.length;
  let content: React.ReactNode = null;
  if (mine && geo) {
    // Smaller than the card that asked, so a full fan (Lillie's Determination: 6+) stays readable
    // without burying the board. The played Trainer is drawn large, so it shrinks more.
    const w = geo.w * (mine.anchor.kind === "trainer" ? PICK_SCALE_TRAINER : PICK_SCALE_ABILITY);
    const stepX = w * 0.3;
    const total = w + (n - 1) * stepX;
    const left0 = Math.max(0, Math.min(geo.cx - total / 2, geo.maxW - total));
    const seen = new Map<string, number>();
    content = cards.map((c, i) => {
      const base = `${c.step}:${c.kind}:${c.name ?? "?"}`;
      const k = seen.get(base) ?? 0;
      seen.set(base, k + 1);
      return (
        <Pick
          key={`${base}:${k}`}
          card={c}
          left={left0 + i * stepX}
          width={w}
          geo={geo}
          z={i + 1}
          i={i}
        />
      );
    });
  }
  return (
    <div
      ref={rootRef}
      className={s.picks}
      data-testid={content ? "selected-cards" : undefined}
      role={content ? "group" : undefined}
      aria-label={content ? `${n} cards picked` : undefined}
      aria-hidden={content ? undefined : true}
    >
      {content}
    </div>
  );
}

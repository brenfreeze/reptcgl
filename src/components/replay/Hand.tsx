"use client";

import { UNKNOWN_CARD } from "@/lib/replay";
import { CardArt } from "./CardArt";
import { usePreviewTrigger } from "./CardPreview";
import s from "./Board.module.css";

function FaceUp({ name }: { name: string }) {
  const { className, ...preview } = usePreviewTrigger(name);
  return (
    <div {...preview} className={`${className} ${s.hcard}`} title={name}>
      <CardArt name={name} size="thumb" fill fallback={<span className={s.hfb}>{name}</span>} />
    </div>
  );
}

interface Props {
  player: string;
  cards: readonly string[];
  /** Only the log owner's hand is shown; the opponent's is always card backs. */
  faceUp: boolean;
  count: number;
  position: "top" | "bottom";
}

export function Hand({ player, cards, faceUp, count, position }: Props) {
  const n = faceUp ? cards.length : count;
  return (
    <div
      className={`${s.hand} ${position === "top" ? s.handTop : ""}`}
      role="group"
      aria-label={`${player}'s hand, ${n} ${n === 1 ? "card" : "cards"}`}
      style={{ "--n1": Math.max(n - 1, 1) } as React.CSSProperties}
    >
      {Array.from({ length: n }, (_, i) => {
        const name = faceUp ? (cards[i] ?? UNKNOWN_CARD) : UNKNOWN_CARD;
        return name === UNKNOWN_CARD ? (
          <div key={i} className={`${s.hcard} ${s.back}`} aria-hidden="true" />
        ) : (
          <FaceUp key={`${i}-${name}`} name={name} />
        );
      })}
    </div>
  );
}

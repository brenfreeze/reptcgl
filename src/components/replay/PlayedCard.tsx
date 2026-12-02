"use client";

import { useMemo } from "react";
import { usePlayback } from "@/stores/playback";
import { CardArt } from "./CardArt";
import { usePreviewTrigger } from "./CardPreview";
import { playedTrainer } from "./view";
import type { PlayerId } from "@/lib/replay";
import s from "./Table.module.css";

interface Props {
  player: PlayerId;
  position: "top" | "bottom";
}

/** The Trainer card played on this line, shown beside this side's Active Spot (out of flow). */
export function PlayedCard({ player, position }: Props) {
  const replay = usePlayback((st) => st.replay);
  const cursor = usePlayback((st) => st.cursor);
  const played = useMemo(() => (replay ? playedTrainer(replay, cursor) : null), [replay, cursor]);
  const card = played && played.player === player ? played.card : "";
  const { className: trig, ...preview } = usePreviewTrigger(card || null, "Trainer");
  if (!played || !card) return null;
  return (
    <div
      {...preview}
      key={played.step}
      className={[
        trig,
        s.played,
        position === "bottom" ? s.right : s.left,
        position === "bottom" ? s.fromHand : s.fromHandTop,
      ]
        .filter(Boolean)
        .join(" ")}
      data-testid="played-trainer"
      role="img"
      aria-label={`${player} played ${card}`}
      title={card}
    >
      <span className={s.playedBox}>
        <CardArt
          name={card}
          size="tile"
          fill
          fallback={
            <span className={s.fb}>
              <span className={s.fbName}>{card}</span>
              <span className={s.fbKind}>Trainer</span>
            </span>
          }
        />
      </span>
    </div>
  );
}

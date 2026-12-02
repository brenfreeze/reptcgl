"use client";
// While a Stadium is in play the table takes it on, like TCG Live's playmat: its art, blurred and
// cropped to its illustration and shown whole across the table, fading into the mat, and an edge glow in the colour of the player who played it.
import Image from "next/image";
import { useCardImage } from "@/lib/cards/client";
import type { Replay } from "@/lib/replay";
import { colorOf } from "./view";
import s from "./Board.module.css";

export function StadiumMat({
  replay,
  stadium,
}: {
  replay: Replay;
  stadium: { name: string; owner: string } | null;
}) {
  const image = useCardImage(stadium?.name ?? null);
  if (!stadium) return null;
  return (
    <div
      // Keyed by name: a new Stadium fades in afresh.
      key={stadium.name}
      className={s.stadiumMat}
      data-testid="stadium-mat"
      data-stadium={stadium.name}
      data-c={colorOf(replay, stadium.owner)}
      aria-hidden="true"
    >
      {image ? (
        // The illustration only: a window onto the card, sized to show the whole picture.
        <div className={s.stadiumMatCrop}>
          <div className={s.stadiumMatCard}>
            <Image src={image.high} alt="" fill unoptimized sizes="1100px" />
          </div>
        </div>
      ) : null}
    </div>
  );
}

"use client";

import Image from "next/image";
import { useState } from "react";
import { useCardImage } from "@/lib/cards/client";
import { ToolIcon } from "./EnergyIcon";
import s from "./ToolArt.module.css";

/**
 * An attached Pokémon Tool as a crop of its card's illustration, pinned to the tile's left edge
 * (so two different Tools stay distinguishable). The plain Tool marker shows until the art loads,
 * or if there is none.
 */
export function ToolArt({ card, index }: { card: string; index: number }) {
  const image = useCardImage(card);
  const [failed, setFailed] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<string | null>(null);
  const src = image && failed !== image.low ? image.low : null;
  return (
    <span
      role="img"
      aria-label={`Tool: ${card}`}
      title={`Tool: ${card}`}
      className={s.tool}
      style={{ "--i": index } as React.CSSProperties}
      data-art={src && loaded === src ? "" : undefined}
    >
      {src ? (
        <span className={s.crop} aria-hidden="true">
          <Image
            src={src}
            alt=""
            fill
            unoptimized
            sizes="80px"
            draggable={false}
            className={s.img}
            onLoad={() => setLoaded(src)}
            onError={() => setFailed(src)}
          />
        </span>
      ) : null}
      {src && loaded === src ? null : (
        <span className={s.icon} aria-hidden="true">
          <ToolIcon card={card} />
        </span>
      )}
    </span>
  );
}

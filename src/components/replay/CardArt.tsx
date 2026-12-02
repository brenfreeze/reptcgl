"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useCardImage } from "@/lib/cards/client";
import s from "./CardArt.module.css";

export type CardArtSize = "tile" | "thumb" | "preview";

interface Props {
  name: string;
  size: CardArtSize;
  /** Shown while loading, when there is no image, and when the image fails to load. */
  fallback?: ReactNode;
  /** Fill the positioned parent instead of sizing to the card ratio. */
  fill?: boolean;
  /** Called when the image has loaded (true) or is not showing (false). */
  onReady?: (ready: boolean) => void;
}

const SIZES: Record<CardArtSize, string> = {
  tile: "140px",
  thumb: "120px",
  preview: "300px",
};

/** Card art straight from TCGdex (unoptimized: the browser loads the CDN image, never proxied). */
export function CardArt({ name, size, fallback, fill, onReady }: Props) {
  const image = useCardImage(name);
  const src = image ? (size === "preview" ? image.high : image.low) : null;
  const [done, setDone] = useState<{ src: string; ok: boolean } | null>(null);
  const loaded = !!src && done?.src === src && done.ok;
  const cb = useRef(onReady);
  useEffect(() => {
    cb.current = onReady;
  });
  useEffect(() => {
    cb.current?.(loaded);
  }, [loaded]);
  const failed = !!src && done?.src === src && !done.ok;

  return (
    <span className={`${s.art} ${fill ? s.fill : ""}`}>
      {!loaded && fallback ? <span className={s.fb}>{fallback}</span> : null}
      {src && !failed ? (
        <Image
          src={src}
          alt={name}
          fill
          unoptimized
          sizes={SIZES[size]}
          loading={size === "preview" ? "eager" : "lazy"}
          draggable={false}
          className={`${s.img} ${loaded ? s.loaded : ""}`}
          onLoad={() => setDone({ src, ok: true })}
          onError={() => setDone({ src, ok: false })}
        />
      ) : null}
    </span>
  );
}

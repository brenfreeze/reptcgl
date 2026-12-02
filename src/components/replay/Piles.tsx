"use client";

import type { PlayerId, PlayerState } from "@/lib/replay";
import { UNKNOWN_CARD } from "@/lib/replay";
import { usePlayback } from "@/stores/playback";
import { CardArt } from "./CardArt";
import s from "./Board.module.css";

function TopCard({ name }: { name: string | undefined }) {
  if (!name || name === UNKNOWN_CARD) return <span className={`${s.pile} ${s.pileBlank}`} />;
  return (
    <span className={s.pile}>
      <CardArt name={name} size="thumb" fill fallback={<span className={s.hfb}>{name}</span>} />
    </span>
  );
}

/** Deck, discard and (when non-empty) Lost Zone piles shown on the mat. */
export function Piles({ player, P, deck }: { player: PlayerId; P: PlayerState; deck: number }) {
  const openSheet = usePlayback((st) => st.openSheet);
  const top = P.discard[P.discard.length - 1];
  const topLost = P.lostZone[P.lostZone.length - 1];
  return (
    <div className={s.piles}>
      <div className={s.pileCol}>
        <span className={`${s.pile} ${s.back}`} aria-hidden="true" />
        <span className={s.pileLabel}>
          Deck ≈ <b>{deck}</b>
        </span>
      </div>
      <button
        type="button"
        className={`${s.pileCol} ${s.pileBtn}`}
        aria-label={`Open ${player}'s discard pile, ${P.discard.length} cards`}
        onClick={() => openSheet({ kind: "pile", owner: player, pile: "discard" })}
      >
        <TopCard name={top} />
        <span className={s.pileLabel} aria-hidden="true">
          Discard <b>{P.discard.length}</b>
        </span>
      </button>
      {P.lostZone.length > 0 ? (
        <button
          type="button"
          className={`${s.pileCol} ${s.pileBtn}`}
          aria-label={`Open ${player}'s Lost Zone pile, ${P.lostZone.length} cards`}
          onClick={() => openSheet({ kind: "pile", owner: player, pile: "lostZone" })}
        >
          <TopCard name={topLost} />
          <span className={s.pileLabel} aria-hidden="true">
            Lost <b>{P.lostZone.length}</b>
          </span>
        </button>
      ) : null}
    </div>
  );
}

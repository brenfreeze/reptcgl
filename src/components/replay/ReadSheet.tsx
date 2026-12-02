"use client";

import { useMemo } from "react";
import { readPlayer } from "@/lib/replay";
import { useCardImages } from "@/lib/cards/client";
import { usePlayback } from "@/stores/playback";
import { CardArt } from "./CardArt";
import { usePreviewTrigger } from "./CardPreview";
import { Sheet } from "./Sheet";
import { handChanceLabel, hiddenLabel } from "./view";
import sheet from "./Sheet.module.css";
import styles from "./ReadSheet.module.css";

function HandCard({ name, count }: { name: string; count: number }) {
  const { className, ...preview } = usePreviewTrigger(name);
  return (
    <li {...preview} data-card={name} className={`${className} ${sheet.pcard}`} title={name}>
      <span className={sheet.pthumb}>
        <CardArt
          name={name}
          size="thumb"
          fill
          fallback={<span className={sheet.pfb}>{name}</span>}
        />
        {count > 1 ? <b className={sheet.pcount}>×{count}</b> : null}
      </span>
      <span className={sheet.pname}>{name}</span>
    </li>
  );
}

function HiddenRow({
  card,
  handUnknown,
}: {
  card: NonNullable<ReturnType<typeof readPlayer>>["cards"][number];
  handUnknown: number;
}) {
  const { className, ...preview } = usePreviewTrigger(card.name);
  return (
    <li {...preview} data-card={card.name} className={`${className} ${styles.row}`}>
      <span className={styles.thumb}>
        <CardArt
          name={card.name}
          size="thumb"
          fill
          fallback={<span className={styles.fb}>{card.name.slice(0, 3)}</span>}
        />
      </span>
      <span className={styles.name}>{card.name}</span>
      <span className={styles.chance} title="Chance at least one is in their hand">
        {handChanceLabel(card, handUnknown)}
      </span>
      <span className={styles.meta}>
        runs ≥ {card.seen} · {hiddenLabel(card)}
      </span>
    </li>
  );
}

export function ReadSheet() {
  const sh = usePlayback((s) => s.sheet);
  const replay = usePlayback((s) => s.replay);
  const cursor = usePlayback((s) => s.cursor);
  const closeSheet = usePlayback((s) => s.closeSheet);
  const player = sh?.kind === "read" ? sh.player : null;

  const read = useMemo(
    () => (replay && player ? readPlayer(replay, cursor, player) : null),
    [replay, cursor, player],
  );
  const hidden = useMemo(
    // Uncapped (Basic Energy) with none known hidden says nothing: leave it out.
    () =>
      (read?.cards ?? []).filter(
        (c) => c.hiddenMin > 0 || (c.hiddenMax !== null && c.hiddenMax > 0),
      ),
    [read],
  );
  const groups = useMemo(() => {
    const m = new Map<string, number>();
    for (const n of read?.handKnown ?? []) m.set(n, (m.get(n) ?? 0) + 1);
    return [...m];
  }, [read]);
  // Request art for everything shown so thumbnails load in one batch.
  useCardImages(
    useMemo(() => [...groups.map(([n]) => n), ...hidden.map((c) => c.name)], [groups, hidden]),
  );

  if (!player || !read) return null;

  return (
    <Sheet
      title={`${player} — what we know`}
      subtitle={`Hand ${read.handSize} (${read.handKnown.length} known) · Deck ≈ ${read.deckSize} · Prizes ${read.prizesLeft} · Seen ${read.seenTotal}/60 cards`}
      onClose={closeSheet}
      footer={
        <>
          <span className="spacer" />
          <button type="button" className="btn" onClick={closeSheet}>
            Close
          </button>
        </>
      }
    >
      <h3 className={styles.h}>Known in hand</h3>
      {groups.length ? (
        <ul className={styles.hand} data-testid="read-hand">
          {groups.map(([n, c]) => (
            <HandCard key={n} name={n} count={c} />
          ))}
        </ul>
      ) : (
        <p className={sheet.empty} data-testid="read-hand">
          Nothing revealed.
        </p>
      )}
      <h3 className={styles.h}>Still hidden</h3>
      <p className={styles.note}>
        Hidden = in the deck, a Prize card or an unnamed hand card. Ranges assume up to 4 copies
        (Basic Energy has no limit). Odds assume hidden cards are shuffled evenly.
      </p>
      {hidden.length ? (
        <ul className={styles.rows} data-testid="read-hidden">
          {hidden.map((c) => (
            <HiddenRow key={c.name} card={c} handUnknown={read.handUnknown} />
          ))}
        </ul>
      ) : (
        <p className={sheet.empty} data-testid="read-hidden">
          Nothing to show yet.
        </p>
      )}
    </Sheet>
  );
}

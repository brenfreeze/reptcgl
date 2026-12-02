"use client";

import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useCardImages } from "@/lib/cards/client";
import { usePlayback } from "@/stores/playback";
import { CardArt } from "./CardArt";
import { usePreviewTrigger } from "./CardPreview";
import { Sheet } from "./Sheet";
import { cardCategory, groupPile, type PileCategory } from "./view";
import styles from "./Sheet.module.css";

const TABS: { id: PileCategory; label: string }[] = [
  { id: "Pokemon", label: "Pokémon" },
  { id: "Trainer", label: "Trainer" },
  { id: "Energy", label: "Energy" },
];

function PileCard({ name, count }: { name: string; count: number }) {
  const { className, ...preview } = usePreviewTrigger(name);
  return (
    <li {...preview} className={`${className} ${styles.pcard}`} title={name}>
      <span className={styles.pthumb}>
        <CardArt
          name={name}
          size="thumb"
          fill
          fallback={<span className={styles.pfb}>{name}</span>}
        />
        <b className={styles.pcount}>×{count}</b>
      </span>
      <span className={styles.pname}>{name}</span>
    </li>
  );
}

export function PileSheet() {
  const sheet = usePlayback((s) => s.sheet);
  const replay = usePlayback((s) => s.replay);
  const cursor = usePlayback((s) => s.cursor);
  const closeSheet = usePlayback((s) => s.closeSheet);
  const uid = useId();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [picked, setPicked] = useState<PileCategory | null>(null);

  const player =
    sheet?.kind === "pile" && replay ? replay.steps[cursor]?.state.players[sheet.owner] : undefined;
  const cards = useMemo(
    () =>
      (sheet?.kind === "pile" && sheet.pile === "lostZone" ? player?.lostZone : player?.discard) ??
      [],
    [sheet, player],
  );
  const entries = useMemo(() => groupPile(cards), [cards]);
  const named = useMemo(() => entries.filter((e) => !e.unknown), [entries]);
  const names = useMemo(() => named.map((e) => e.name), [named]);
  const images = useCardImages(names);

  if (sheet?.kind !== "pile" || !replay) return null;

  const groups: Record<PileCategory, typeof named> = { Pokemon: [], Trainer: [], Energy: [] };
  for (const e of named) groups[cardCategory(e.name, replay, images[e.name])].push(e);
  const total = (c: PileCategory) => groups[c].reduce((n, e) => n + e.count, 0);
  const unnamed = entries.find((e) => e.unknown)?.count ?? 0;
  const active = picked ?? TABS.find((t) => groups[t.id].length)?.id ?? "Pokemon";

  const onKey = (e: KeyboardEvent, i: number) => {
    const last = TABS.length - 1;
    const next =
      e.key === "ArrowRight"
        ? (i + 1) % TABS.length
        : e.key === "ArrowLeft"
          ? (i + last) % TABS.length
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? last
              : null;
    if (next === null) return;
    e.preventDefault();
    setPicked(TABS[next]!.id);
    tabRefs.current[next]?.focus();
  };

  return (
    <Sheet
      title={`${sheet.owner} · ${sheet.pile === "lostZone" ? "Lost Zone" : "Discard pile"}`}
      subtitle={`${cards.length} card${cards.length === 1 ? "" : "s"} at step ${cursor}, most recent first.`}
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
      {cards.length ? (
        <>
          <div className={styles.tabs} role="tablist" aria-label="Card type">
            {TABS.map((t, i) => (
              <button
                key={t.id}
                ref={(el) => {
                  tabRefs.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`${uid}-tab-${t.id}`}
                aria-selected={active === t.id}
                aria-controls={`${uid}-panel-${t.id}`}
                tabIndex={active === t.id ? 0 : -1}
                className={styles.tab}
                onClick={() => setPicked(t.id)}
                onKeyDown={(e) => onKey(e, i)}
              >
                {t.label} <b>{total(t.id)}</b>
              </button>
            ))}
          </div>
          {TABS.map((t) => (
            <div
              key={t.id}
              role="tabpanel"
              id={`${uid}-panel-${t.id}`}
              aria-labelledby={`${uid}-tab-${t.id}`}
              hidden={active !== t.id}
            >
              {groups[t.id].length ? (
                <ul className={styles.pileGrid}>
                  {groups[t.id].map((e) => (
                    <PileCard key={e.name} name={e.name} count={e.count} />
                  ))}
                </ul>
              ) : (
                <p className={styles.empty}>No {t.label} cards here.</p>
              )}
            </div>
          ))}
          {unnamed > 0 ? (
            <p className={styles.unnamed}>
              {unnamed} card{unnamed === 1 ? "" : "s"} not named in log
            </p>
          ) : null}
        </>
      ) : (
        <p className={styles.empty}>Nothing here yet.</p>
      )}
    </Sheet>
  );
}

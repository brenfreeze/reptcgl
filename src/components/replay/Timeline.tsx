"use client";

import { useMemo, useRef } from "react";
import { usePlayback } from "@/stores/playback";
import { colorOf, koSteps, turnSegments } from "./view";
import styles from "./Transport.module.css";

export function Timeline() {
  const replay = usePlayback((s) => s.replay);
  const cursor = usePlayback((s) => s.cursor);
  const seek = usePlayback((s) => s.seek);
  const ref = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const segments = useMemo(() => (replay ? turnSegments(replay) : []), [replay]);
  const kos = useMemo(() => (replay ? koSteps(replay) : []), [replay]);

  if (!replay) return null;
  const n = replay.steps.length;
  const step = replay.steps[cursor];
  const turn = step?.state.turn;

  const seekX = (x: number) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r || r.width === 0) return;
    seek(Math.floor(((x - r.left) / r.width) * n));
  };

  return (
    <div
      ref={ref}
      className={styles.strip}
      role="slider"
      tabIndex={0}
      aria-label="Replay position"
      aria-valuemin={0}
      aria-valuemax={n - 1}
      aria-valuenow={cursor}
      aria-valuetext={
        turn?.player
          ? `Step ${cursor}, turn ${turn.number}, ${turn.player}`
          : `Step ${cursor}, setup`
      }
      onPointerDown={(e) => {
        dragging.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        seekX(e.clientX);
      }}
      onPointerMove={(e) => {
        if (dragging.current) seekX(e.clientX);
      }}
      onPointerUp={() => {
        dragging.current = false;
      }}
      onPointerCancel={() => {
        dragging.current = false;
      }}
    >
      {segments.map((s) => {
        const w = ((s.end - s.start) / n) * 100;
        return (
          <div
            key={s.start}
            className={styles.seg}
            data-c={s.player ? colorOf(replay, s.player) : undefined}
            style={{ left: `${(s.start / n) * 100}%`, width: `${w}%` }}
            title={s.title}
          >
            {w > 3.2 && (
              <span className={s.label.length > 3 ? styles.long : undefined}>{s.label}</span>
            )}
          </div>
        );
      })}
      {kos.map((i) => (
        <i key={i} className={styles.tick} style={{ left: `${((i + 0.5) / n) * 100}%` }} />
      ))}
      <i className={styles.head} style={{ left: `${((cursor + 0.5) / n) * 100}%` }} />
    </div>
  );
}

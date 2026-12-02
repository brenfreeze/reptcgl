"use client";

import { memo, useEffect, useMemo, useRef } from "react";
import type { Replay, Step } from "@/lib/replay";
import { usePlayback } from "@/stores/playback";
import { PlayerText } from "./PlayerText";
import { colorOf, stepTag, turnSegments, type StepTag } from "./view";
import styles from "./Log.module.css";

const TAG_CLASS: Record<StepTag, string> = {
  ATK: styles.atk ?? "",
  KO: styles.ko ?? "",
  PRIZE: styles.prize ?? "",
  EVO: "",
  STATUS: "",
  WIN: styles.win ?? "",
};

/**
 * One log row. Subscribes to two booleans only, so a cursor change re-renders
 * at most the rows whose current/future state flips (a handful), not all of them.
 */
const Row = memo(function Row({ replay, step }: { replay: Replay; step: Step }) {
  const i = step.index;
  const isCur = usePlayback((s) => s.cursor === i);
  const isFut = usePlayback((s) => s.cursor < i);
  const seek = usePlayback((s) => s.seek);
  const state = [isCur ? styles.cur : "", isFut && !isCur ? styles.fut : ""];
  const a = step.action;

  if (a.type === "turnStart") {
    return (
      <button
        type="button"
        data-step={i}
        data-c={a.player ? colorOf(replay, a.player) : undefined}
        aria-current={isCur ? "step" : undefined}
        className={[styles.row, styles.turn, ...state].filter(Boolean).join(" ")}
        onClick={() => seek(i)}
      >
        {a.player ? `Turn ${a.number} · ${a.player}` : step.text}
      </button>
    );
  }

  const tag = stepTag(a);
  const depth = Math.min(step.depth, 2);
  return (
    <button
      type="button"
      data-step={i}
      aria-current={isCur ? "step" : undefined}
      className={[styles.row, depth ? styles[`d${depth}`] : "", ...state].filter(Boolean).join(" ")}
      onClick={() => seek(i)}
    >
      <span className={styles.ln}>{step.lineNo}</span>
      <span className={styles.tx}>
        <PlayerText replay={replay} text={step.text} />
        {step.details.length > 0 && <span className={styles.dt}>{step.details.join(" · ")}</span>}
      </span>
      {tag ? <span className={`${styles.tag} ${TAG_CLASS[tag]}`}>{tag}</span> : <span />}
    </button>
  );
});

/** Memoized on the replay: never re-renders on cursor changes. */
const Rows = memo(function Rows({ replay }: { replay: Replay }) {
  return (
    <>
      {replay.steps.map((step) => (
        <Row key={step.index} replay={replay} step={step} />
      ))}
    </>
  );
});

/**
 * The collapsed log: a thin strip showing where the cursor is in the log (current line / total
 * lines, and a vertical track of the turns, coloured by player). The whole strip expands the log.
 */
function MiniLog({
  replay,
  cursor,
  onExpand,
}: {
  replay: Replay;
  cursor: number;
  onExpand: () => void;
}) {
  const segments = useMemo(() => turnSegments(replay), [replay]);
  const n = replay.steps.length;
  const line = replay.steps[cursor]?.lineNo ?? 0;
  const total = replay.steps[n - 1]?.lineNo ?? 0;
  return (
    <aside className={`${styles.col} ${styles.mini}`} data-testid="log-mini">
      <button
        type="button"
        className={styles.miniBtn}
        aria-expanded={false}
        aria-label={`Show battle log (line ${line} of ${total})`}
        title="Show battle log"
        onClick={onExpand}
      >
        <svg className={styles.chev} viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
          <path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
        <span className={styles.miniNum} data-testid="log-mini-count" aria-hidden="true">
          <b>{line}</b>
          <span>{total}</span>
        </span>
        <span className={styles.track} aria-hidden="true">
          {segments.map((sg) => (
            <i
              key={sg.start}
              className={styles.trackSeg}
              data-c={sg.player ? colorOf(replay, sg.player) : undefined}
              data-past={sg.start <= cursor || undefined}
              style={
                {
                  "--a": `${(sg.start / n) * 100}%`,
                  "--b": `${((sg.end - sg.start) / n) * 100}%`,
                } as React.CSSProperties
              }
            />
          ))}
          <i
            className={styles.trackHead}
            style={{ "--a": `${((cursor + 0.5) / n) * 100}%` } as React.CSSProperties}
          />
        </span>
      </button>
    </aside>
  );
}

export function BattleLog({
  collapsed = false,
  onToggle,
}: {
  collapsed?: boolean;
  onToggle?: () => void;
}) {
  const replay = usePlayback((s) => s.replay);
  const cursor = usePlayback((s) => s.cursor);
  const logRef = useRef<HTMLDivElement>(null);
  const rows = useMemo(() => (replay ? <Rows replay={replay} /> : null), [replay]);

  // Scroll the container (never the page) only when the current row is out of view.
  useEffect(() => {
    const log = logRef.current;
    const row = log?.querySelector<HTMLElement>(`[data-step="${cursor}"]`);
    if (!log || !row) return;
    const top = row.offsetTop;
    const sc = log.scrollTop;
    const vh = log.clientHeight;
    if (top < sc + 36 || top + row.offsetHeight > sc + vh) {
      log.scrollTop = Math.max(0, top - vh / 3);
    }
  }, [cursor, replay, collapsed]);

  if (!replay) return null;
  if (collapsed && onToggle) return <MiniLog replay={replay} cursor={cursor} onExpand={onToggle} />;
  return (
    <aside className={styles.col}>
      <div className={styles.head}>
        <h2>Battle log</h2>
        <span className={styles.count}>{replay.steps.length} steps</span>
        {onToggle ? (
          <button
            type="button"
            className={styles.collapse}
            aria-expanded={true}
            aria-label="Hide battle log"
            title="Hide battle log"
            onClick={onToggle}
          >
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <path d="M10 3L5 8l5 5" fill="none" stroke="currentColor" strokeWidth="2" />
            </svg>
          </button>
        ) : null}
      </div>
      <div ref={logRef} className={styles.log} role="region" aria-label="Battle log">
        {rows}
      </div>
    </aside>
  );
}

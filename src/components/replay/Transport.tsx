"use client";

import { SPEEDS, usePlayback, type Speed } from "@/stores/playback";
import { Timeline } from "./Timeline";
import styles from "./Transport.module.css";

const stroke = {
  viewBox: "0 0 24 24",
  width: 18,
  height: 18,
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.4,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;
const solid = {
  viewBox: "0 0 24 24",
  width: 18,
  height: 18,
  fill: "currentColor",
  "aria-hidden": true,
} as const;

export function Transport() {
  const replay = usePlayback((s) => s.replay);
  const cursor = usePlayback((s) => s.cursor);
  const playing = usePlayback((s) => s.playing);
  const speed = usePlayback((s) => s.speed);
  const setSpeed = usePlayback((s) => s.setSpeed);
  const stepBy = usePlayback((s) => s.stepBy);
  const turnBy = usePlayback((s) => s.turnBy);
  const togglePlay = usePlayback((s) => s.togglePlay);

  if (!replay) return null;
  const last = replay.steps.length - 1;

  return (
    <div className={`${styles.transport}`}>
      <Timeline />
      <div className={styles.controls}>
        <button
          type="button"
          className="ibtn"
          aria-label="Previous turn"
          title="Previous turn (Shift+←)"
          onClick={() => turnBy(-1)}
        >
          <svg {...solid}>
            <path d="M6 5h2.2v14H6zM19 5v14L9.5 12z" />
          </svg>
        </button>
        <button
          type="button"
          className="ibtn"
          aria-label="Previous step"
          title="Previous step (←)"
          onClick={() => stepBy(-1)}
        >
          <svg {...stroke}>
            <path d="M15 6l-6 6 6 6" />
          </svg>
        </button>
        <button
          type="button"
          className="ibtn ibtn-play"
          aria-label={playing ? "Pause" : "Play"}
          title="Play / pause (Space)"
          onClick={togglePlay}
        >
          {playing ? (
            <svg {...solid}>
              <path d="M6 5h4v14H6zM14 5h4v14h-4z" />
            </svg>
          ) : (
            <svg {...solid}>
              <path d="M7 4.5v15l12-7.5z" />
            </svg>
          )}
        </button>
        <button
          type="button"
          className="ibtn"
          aria-label="Next step"
          title="Next step (→)"
          onClick={() => stepBy(1)}
        >
          <svg {...stroke}>
            <path d="M9 6l6 6-6 6" />
          </svg>
        </button>
        <button
          type="button"
          className="ibtn"
          aria-label="Next turn"
          title="Next turn (Shift+→)"
          onClick={() => turnBy(1)}
        >
          <svg {...solid}>
            <path d="M15.8 5H18v14h-2.2zM5 5v14l9.5-7z" />
          </svg>
        </button>
        <select
          className={styles.speed}
          aria-label="Playback speed"
          value={speed}
          onChange={(e) => setSpeed(Number(e.target.value) as Speed)}
        >
          {SPEEDS.map((v) => (
            <option key={v} value={v}>
              {v}×
            </option>
          ))}
        </select>
        <span className={styles.pos} data-testid="position">
          Step {cursor} / {last}
        </span>
        <span className={styles.spacer} />
        <span className={styles.legend}>
          <i />
          Knockout
        </span>
        <span className={styles.keys}>
          <kbd className="kbd">←</kbd>
          <kbd className="kbd">→</kbd> step · <kbd className="kbd">Shift</kbd> turn ·{" "}
          <kbd className="kbd">Space</kbd> play
        </span>
      </div>
    </div>
  );
}

"use client";

import type { Replay, Step } from "@/lib/replay";
import { usePlayback } from "@/stores/playback";
import { CardArt } from "./CardArt";
import { usePreviewTrigger } from "./CardPreview";
import { PlayerText } from "./PlayerText";
import { captionFor, colorOf, turnLabel } from "./view";
import s from "./Board.module.css";

function StadiumCard({ replay, name, owner }: { replay: Replay; name: string; owner: string }) {
  const { className, ...handlers } = usePreviewTrigger(name, "Stadium");
  return (
    <div
      className={`${s.stadium} ${className}`}
      data-testid="stadium"
      data-c={colorOf(replay, owner)}
      role="group"
      aria-label={`Stadium: ${name}`}
      title={`Stadium: ${name}`}
      {...handlers}
    >
      <span className={s.stadiumArt}>
        <CardArt
          name={name}
          size="thumb"
          fill
          fallback={<span className={s.stadiumFb}>{name}</span>}
        />
      </span>
      <small>Stadium</small>
    </div>
  );
}

/** The result, over the middle of the table, with the way into the match stats. */
function WinnerBanner({ replay, winner }: { replay: Replay; winner: string }) {
  const openSheet = usePlayback((st) => st.openSheet);
  return (
    <div className={s.winnerWrap}>
      <div className={s.winner} data-c={colorOf(replay, winner)} role="status">
        <span className={s.winnerName} data-testid="winner">
          {winner} wins
        </span>
        <button type="button" className={s.winnerBtn} onClick={() => openSheet({ kind: "stats" })}>
          Match stats
        </button>
      </div>
    </div>
  );
}

/**
 * The line between the two sides, printed like a playmat: a centre line with a Poké Ball. The
 * Stadium in play overhangs it on the left; the winner banner sits over the middle of the table.
 */
export function CenterRail({ replay, step }: { replay: Replay; step: Step }) {
  const { state } = step;
  return (
    <div className={s.rail} data-testid="rail">
      <span className={s.ball} data-testid="pokeball" aria-hidden="true" />
      <div className={s.railStadium}>
        {state.stadium ? (
          <StadiumCard replay={replay} name={state.stadium.name} owner={state.stadium.owner} />
        ) : null}
      </div>
      {state.winner ? <WinnerBanner replay={replay} winner={state.winner} /> : null}
    </div>
  );
}

/** The current turn and log line, under the table. Fixed height: long lines are cut, never wrap. */
export function CaptionBar({
  replay,
  step,
  playing,
}: {
  replay: Replay;
  step: Step;
  playing: boolean;
}) {
  const { turn } = step.state;
  const text = captionFor(step);
  return (
    <div className={s.captionBar}>
      <span
        className={s.turnLabel}
        data-testid="turn-label"
        data-c={turn.player ? colorOf(replay, turn.player) : undefined}
      >
        {turnLabel(step)}
        {turn.player ? <span className={s.turnWho}> · {turn.player}</span> : null}
      </span>
      <p
        className={s.caption}
        data-testid="caption"
        aria-live={playing ? "off" : "polite"}
        title={text}
      >
        <PlayerText replay={replay} text={text} />
      </p>
    </div>
  );
}

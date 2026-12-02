"use client";

import { useState } from "react";
import type { GameState, Replay, Step } from "@/lib/replay";
import { usePlayback } from "@/stores/playback";
import { CardArt } from "./CardArt";
import { usePreviewTrigger } from "./CardPreview";
import { PlayerText } from "./PlayerText";
import { captionFor, colorOf, sides, turnLabel } from "./view";
import s from "./Board.module.css";

type Stadium = NonNullable<GameState["stadium"]>;

/**
 * The Stadium in play. It slides in from its player's side of the table; one that's replaced (or
 * discarded) fades out toward its own player's side while the new one comes in.
 */
function StadiumSlot({ replay, stadium }: { replay: Replay; stadium: Stadium | null }) {
  const flipped = usePlayback((st) => st.flipped);
  const [top] = sides(replay, flipped);
  // The Stadium shown last render, and the one on its way out (derived during render, not in an
  // effect: React's pattern for state that follows a prop).
  const [shown, setShown] = useState(stadium);
  const [leaving, setLeaving] = useState<Stadium | null>(null);
  if (shown?.name !== stadium?.name || shown?.owner !== stadium?.owner) {
    setShown(stadium);
    setLeaving(shown);
  }
  const from = (owner: string) => (owner === top ? "top" : "bottom");
  return (
    <>
      {leaving ? (
        <StadiumCard
          key={`out-${leaving.owner}-${leaving.name}`}
          replay={replay}
          name={leaving.name}
          owner={leaving.owner}
          side={from(leaving.owner)}
          leaving
          onGone={() => setLeaving(null)}
        />
      ) : null}
      {stadium ? (
        <StadiumCard
          key={`in-${stadium.owner}-${stadium.name}`}
          replay={replay}
          name={stadium.name}
          owner={stadium.owner}
          side={from(stadium.owner)}
        />
      ) : null}
    </>
  );
}

function StadiumCard({
  replay,
  name,
  owner,
  side,
  leaving,
  onGone,
}: {
  replay: Replay;
  name: string;
  owner: string;
  /** The side of the table its player sits on: it comes from (and leaves toward) there. */
  side: "top" | "bottom";
  leaving?: boolean;
  onGone?: () => void;
}) {
  const { className, ...handlers } = usePreviewTrigger(leaving ? null : name, "Stadium");
  if (leaving) {
    return (
      <div
        className={`${s.stadium} ${s.stadiumOut}`}
        data-testid="stadium-leaving"
        data-from={side}
        data-c={colorOf(replay, owner)}
        aria-hidden="true"
        onAnimationEnd={(e) => {
          if (e.target === e.currentTarget) onGone?.();
        }}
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
  return (
    <div
      className={`${s.stadium} ${s.stadiumIn} ${className}`}
      data-testid="stadium"
      data-from={side}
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
        <StadiumSlot replay={replay} stadium={state.stadium} />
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

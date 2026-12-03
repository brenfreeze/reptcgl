// Whose turn it is, on the table itself: a soft glow in the on-turn player's colour rising from
// their edge (crossfading to the other side when the turn passes), and at each turn start a swoosh
// that sweeps across the table toward the player whose turn begins.
import type { PlayerId, Replay, Step } from "@/lib/replay";
import { colorOf } from "./view";
import s from "./Board.module.css";

export function TurnGlow({
  replay,
  step,
  top,
  bottom,
}: {
  replay: Replay;
  step: Step;
  top: PlayerId;
  bottom: PlayerId;
}) {
  const on = step.state.winner ? null : step.state.turn.player;
  // Both layers are always mounted, so the handover is an opacity transition.
  return (
    <>
      {(
        [
          ["top", top],
          ["bottom", bottom],
        ] as const
      ).map(([side, player]) => (
        <div
          key={side}
          className={s.turnGlow}
          data-testid="turn-glow"
          data-side={side}
          data-on={on === player ? "true" : "false"}
          data-c={colorOf(replay, player)}
          aria-hidden="true"
        />
      ))}
    </>
  );
}

/** Mount with `key={cursor}` so landing on a turn start plays the swoosh again. */
export function TurnSwoosh({ replay, step, top }: { replay: Replay; step: Step; top: PlayerId }) {
  const a = step.action;
  if (a.type !== "turnStart" || !a.player || step.state.winner) return null;
  const to = a.player === top ? "top" : "bottom";
  return (
    <div
      className={s.turnSwoosh}
      data-testid="turn-swoosh"
      data-to={to}
      data-c={colorOf(replay, a.player)}
      aria-hidden="true"
    >
      <div className={s.turnSwooshBand} />
    </div>
  );
}

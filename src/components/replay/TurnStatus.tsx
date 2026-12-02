"use client";

import { useMemo } from "react";
import { useCardImages } from "@/lib/cards/client";
import type { PlayerId, Replay } from "@/lib/replay";
import { turnStatus } from "./view";
import s from "./Board.module.css";

const cx = (...a: (string | false | undefined)[]) => a.filter(Boolean).join(" ");

/**
 * The once-per-turn actions (Supporter, Energy attachment, retreat, Stadium), lit once used this
 * turn. Always rendered (dim off-turn) so the header never changes size between steps.
 */
export function TurnStatus({
  replay,
  index,
  player,
}: {
  replay: Replay;
  index: number;
  player: PlayerId;
}) {
  const st = useMemo(() => turnStatus(replay, index, player), [replay, index, player]);
  const images = useCardImages(st.trainers);
  const supporter = st.trainers.find((t) => images[t]?.trainerType === "Supporter");
  const items: { key: string; label: string; done: boolean; title: string }[] = [
    {
      key: "supporter",
      label: "Supporter",
      done: !!supporter,
      title: supporter ? `Supporter played: ${supporter}` : "No Supporter played this turn",
    },
    {
      key: "energy",
      label: "Energy",
      done: st.energy,
      title: st.energy ? "Energy attached this turn" : "No Energy attached this turn",
    },
    {
      key: "retreat",
      label: "Retreat",
      done: st.retreat,
      title: st.retreat ? "Retreated this turn" : "Hasn't retreated this turn",
    },
    {
      key: "stadium",
      label: "Stadium",
      done: st.stadium,
      title: st.stadium ? "Stadium played this turn" : "No Stadium played this turn",
    },
  ];
  return (
    <ul
      className={cx(s.status, !st.onTurn && s.statusOff)}
      data-testid="turn-status"
      aria-label={st.onTurn ? "This turn" : "Not their turn"}
    >
      {items.map((it) => (
        <li
          key={it.key}
          className={cx(s.chip, it.done && s.chipDone)}
          data-status={it.key}
          data-done={it.done || undefined}
          title={st.onTurn ? it.title : undefined}
        >
          {it.done ? (
            <svg viewBox="0 0 12 12" width="9" height="9" aria-hidden="true">
              <path
                d="M2 6.5 5 9l5-6"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          ) : null}
          {it.label}
          <span className={s.srOnly}>{it.done ? " used" : " not used"}</span>
        </li>
      ))}
    </ul>
  );
}

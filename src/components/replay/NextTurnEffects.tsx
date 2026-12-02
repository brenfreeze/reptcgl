"use client";
// Attack effects still running ("During your opponent's next turn, they can't play Items"), shown
// on the side of the player they apply to, after the once-per-turn chips.
import { useMemo } from "react";
import { useCardImages } from "@/lib/cards/client";
import type { PlayerId, Replay } from "@/lib/replay";
import { nextTurnEffects, recentAttackers } from "./effects";
import s from "./Board.module.css";

export function NextTurnEffects({
  replay,
  index,
  player,
}: {
  replay: Replay;
  index: number;
  player: PlayerId;
}) {
  const attackers = useMemo(() => recentAttackers(replay, index), [replay, index]);
  const images = useCardImages(attackers);
  const effects = useMemo(
    () =>
      nextTurnEffects(replay, index, (pokemon, attack) => {
        const want = attack.toLowerCase();
        return images[pokemon]?.attacks?.find((a) => a.name.toLowerCase() === want)?.effect;
      }).filter((e) => e.affected === player),
    [replay, index, images, player],
  );
  if (effects.length === 0) return null;
  return (
    <ul className={s.effects} aria-label="Effects from attacks">
      {effects.map((e) => (
        <li
          key={e.key}
          className={s.effect}
          data-testid="next-turn-effect"
          data-player={player}
          title={`${e.attacker}'s ${e.attack}: ${e.printed}`}
        >
          <b className={s.effectName}>{e.attack}</b>
          <span className={s.effectText}>{e.text}</span>
        </li>
      ))}
    </ul>
  );
}

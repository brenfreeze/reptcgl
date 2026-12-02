import type { PlayerId, Replay } from "@/lib/replay";
import { colorOf, splitPlayerNames } from "./view";

/** A player's name in their color (blue = goes first, red = goes second). */
export function PlayerName({ replay, player }: { replay: Replay; player: PlayerId }) {
  return (
    <span className="pn" data-c={colorOf(replay, player)}>
      {player}
    </span>
  );
}

/** Log text with every player name colored. */
export function PlayerText({ replay, text }: { replay: Replay; text: string }) {
  return (
    <>
      {splitPlayerNames(text, replay.players).map((part, i) =>
        part.player ? (
          <PlayerName key={i} replay={replay} player={part.player} />
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </>
  );
}

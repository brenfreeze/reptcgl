"use client";

import { usePlayback } from "@/stores/playback";
import { CaptionBar, CenterRail } from "./CenterRail";
import { CoinFlip } from "./CoinFlip";
import { PlayerSide } from "./PlayerSide";
import { StadiumMat } from "./StadiumMat";
import { TurnGlow, TurnSwoosh } from "./TurnLight";
import { sides } from "./view";
import s from "./Board.module.css";

export function Board() {
  const replay = usePlayback((st) => st.replay);
  const cursor = usePlayback((st) => st.cursor);
  const flipped = usePlayback((st) => st.flipped);
  const playing = usePlayback((st) => st.playing);
  const step = replay?.steps[cursor];
  if (!replay || !step) return null;

  const [top, bottom] = sides(replay, flipped);
  return (
    <div className={s.board}>
      <StadiumMat stadium={step.state.stadium} />
      <TurnGlow replay={replay} step={step} top={top} bottom={bottom} />
      <PlayerSide
        replay={replay}
        state={step.state}
        player={top}
        position="top"
        focus={step.focus.filter((f) => f.owner === top)}
      />
      <CenterRail replay={replay} step={step} />
      <CoinFlip key={cursor} replay={replay} cursor={cursor} />
      <TurnSwoosh key={`swoosh-${cursor}`} replay={replay} step={step} top={top} />
      <PlayerSide
        replay={replay}
        state={step.state}
        player={bottom}
        position="bottom"
        focus={step.focus.filter((f) => f.owner === bottom)}
      />
      <CaptionBar replay={replay} step={step} playing={playing} />
    </div>
  );
}

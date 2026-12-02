import type { CSSProperties } from "react";
import type { Replay } from "@/lib/replay";
import { CoinFace } from "./CoinFace";
import { coinFlip } from "./view";
import s from "./Coin.module.css";

const SLICES = 32;
const SLICE_INDEXES = Array.from({ length: SLICES }, (_, i) => i);

/** Overlay coin for coin-flip steps. Mount with `key={cursor}` so each step replays the toss. */
export function CoinFlip({ replay, cursor }: { replay: Replay; cursor: number }) {
  const flip = coinFlip(replay, cursor);
  if (!flip) return null;
  const { result } = flip;
  const label = result ? `Coin flip: ${result}` : "Coin flip";
  return (
    <div className={s.stage}>
      <div className={s.shadow} />
      <div className={s.toss}>
        <div className={s.rest}>
          <div className={s.coin} data-result={result ?? "none"} role="img" aria-label={label}>
            <span className={`${s.face} ${s.front}`}>
              <CoinFace kind={result ? "heads" : "none"} />
            </span>
            <span className={`${s.face} ${s.back}`}>
              <CoinFace kind={result ? "tails" : "none"} />
            </span>
            {SLICE_INDEXES.map((i) => (
              <span key={i} className={s.slice} style={{ "--i": i } as CSSProperties} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

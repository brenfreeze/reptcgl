import type { Focus, GameState, PlayerId, Replay } from "@/lib/replay";
import { usePlayback } from "@/stores/playback";
import { deckCount } from "@/lib/replay";
import { EmptySlot } from "./EmptySlot";
import { Hand } from "./Hand";
import { KoGhost } from "./KoGhost";
import { Piles } from "./Piles";
import { PokemonCard } from "./PokemonCard";
import { PrizeCards } from "./PrizeCards";
import { PlayedCard } from "./PlayedCard";
import { SelectedCards } from "./SelectedCards";
import { NextTurnEffects } from "./NextTurnEffects";
import { TurnStatus } from "./TurnStatus";
import { abilitiesThisTurn, colorOf, turnCount } from "./view";
import { useMemo } from "react";
import tb from "./Table.module.css";
import s from "./Board.module.css";

const cx = (...a: (string | false | undefined)[]) => a.filter(Boolean).join(" ");

interface Props {
  replay: Replay;
  state: GameState;
  player: PlayerId;
  position: "top" | "bottom";
  focus: Focus[];
}

export function PlayerSide({ replay, state, player, position, focus }: Props) {
  const openSheet = usePlayback((st) => st.openSheet);
  const cursor = usePlayback((st) => st.cursor);
  const abilities = useMemo(() => abilitiesThisTurn(replay, cursor), [replay, cursor]);
  const P = state.players[player];
  if (!P) return null;
  const abilityOf = (uid: number) => {
    const a = abilities.get(uid);
    return a && a.owner === player ? a : undefined;
  };

  const fAt = (zone: Focus["zone"], index: number) =>
    focus.find((f) => f.zone === zone && f.index === index && f.tone !== "ko");
  const ko = focus.find((f) => f.tone === "ko");

  const bench: React.ReactNode[] = P.bench.map((m, i) => (
    <PokemonCard
      key={m.uid}
      mon={m}
      zone="bench"
      focus={fAt("bench", i)}
      ability={abilityOf(m.uid)?.ability}
      abilityCurrent={abilityOf(m.uid)?.current}
    />
  ));
  if (ko && ko.zone === "bench") {
    bench.splice(ko.index, 0, <KoGhost key="ko" name={ko.name ?? ""} />);
  }
  const slots = Math.max(5, bench.length);
  for (let i = bench.length; i < slots; i++) bench.push(<EmptySlot key={`e${i}`} />);

  // Retreating: the Active slot reads as empty and the Pokémon waits beside it (opposite the
  // played-Trainer side) until the log names the new Active.
  const retreating =
    P.retreating && P.active && !(ko && ko.zone === "active") ? (
      <div
        className={cx(tb.retreating, position === "bottom" ? tb.left : tb.right)}
        data-testid="retreating"
        aria-label={`${P.active.name} is retreating`}
      >
        <span className={tb.retreatTag} aria-hidden="true">
          Retreating
        </span>
        <PokemonCard key={P.active.uid} mon={P.active} zone="active" focus={fAt("active", 0)} />
      </div>
    ) : null;

  const activeNode =
    ko && ko.zone === "active" ? (
      <KoGhost name={ko.name ?? ""} active />
    ) : retreating ? (
      <EmptySlot label="Active" active />
    ) : P.active ? (
      <PokemonCard
        key={P.active.uid}
        mon={P.active}
        zone="active"
        focus={fAt("active", 0)}
        ability={abilityOf(P.active.uid)?.ability}
        abilityCurrent={abilityOf(P.active.uid)?.current}
      />
    ) : (
      <EmptySlot label="Active" active />
    );

  const deck = deckCount(state, player);
  const turns = turnCount(replay, cursor, player);
  const onTurn = state.turn.player === player && !state.winner;
  const head = (
    <div className={s.head}>
      <span className={s.pname}>{player}</span>
      {state.winner === player ? (
        <span className={s.flag}>Winner</span>
      ) : onTurn ? (
        <span className={cx(s.flag, s.flagSoft)}>On turn</span>
      ) : null}
      <span className={s.stat}>
        <b>{P.prizesLeft}</b> {P.prizesLeft === 1 ? "prize" : "prizes"} left
      </span>
      {player === replay.logOwner ? (
        <span className={s.stat} title="Estimated from draws and plays in the log">
          Hand ≈ <b>{P.handEstimate}</b>
        </span>
      ) : (
        <button
          type="button"
          className={cx(s.stat, s.pilebtn)}
          title="What the log reveals about their hand and deck"
          onClick={() => openSheet({ kind: "read", player })}
        >
          Hand ≈ <b>{P.handEstimate}</b>
        </button>
      )}
      <button
        type="button"
        className={cx(s.stat, s.pilebtn)}
        onClick={() => openSheet({ kind: "pile", owner: player, pile: "discard" })}
      >
        Discard <b>{P.discard.length}</b>
      </button>
      {P.lostZone.length > 0 ? (
        <button
          type="button"
          className={cx(s.stat, s.pilebtn)}
          onClick={() => openSheet({ kind: "pile", owner: player, pile: "lostZone" })}
        >
          Lost Zone <b>{P.lostZone.length}</b>
        </button>
      ) : null}
      <span className={cx(s.stat, s.deckStat)}>
        Deck ≈ <b>{deck}</b>
      </span>
      <span className={s.stat}>
        Damage dealt <b>{P.damageDealt}</b>
      </span>
    </div>
  );
  // Its own row, always rendered: the stats line above never wraps because of it (layout shift).
  const turnRow = (
    <div className={s.turnRow}>
      <span className={s.stat} data-testid="turn-count" data-player={player}>
        Turn <b>{turns || "—"}</b>
      </span>
      <TurnStatus replay={replay} index={cursor} player={player} />
      <NextTurnEffects replay={replay} index={cursor} player={player} />
    </div>
  );

  const hand = (
    <Hand
      player={player}
      cards={P.hand}
      faceUp={player === replay.logOwner}
      count={P.handEstimate}
      position={position}
    />
  );
  const activeRow = (
    <div className={s.activeRow}>
      <div className={tb.anchor}>
        {activeNode}
        {retreating}
        <PlayedCard player={player} position={position} />
      </div>
    </div>
  );
  const benchRow = (
    <div
      className={s.bench}
      style={{ "--slots": slots } as React.CSSProperties}
      role="group"
      aria-label="Bench"
    >
      {bench}
    </div>
  );

  return (
    <section className={cx(s.side, tb.rel)} data-c={colorOf(replay, player)} aria-label={player}>
      {/* Text at the table's outer edges, hands between it and the field. */}
      {position === "top" ? head : null}
      {position === "top" ? turnRow : null}
      {position === "top" ? hand : null}
      <div className={s.sideBody}>
        <PrizeCards left={P.prizesLeft} />
        <div className={s.field}>
          {position === "top" ? (
            <>
              {benchRow}
              {activeRow}
            </>
          ) : (
            <>
              {activeRow}
              {benchRow}
            </>
          )}
        </div>
        <Piles player={player} P={P} deck={deck} />
      </div>
      {position === "bottom" ? hand : null}
      {position === "bottom" ? turnRow : null}
      {position === "bottom" ? head : null}
      <SelectedCards player={player} />
    </section>
  );
}

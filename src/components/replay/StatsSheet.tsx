"use client";

import { useMemo, type ReactNode } from "react";
import { gameStats, type PlayerStats } from "@/lib/replay";
import { usePlayback } from "@/stores/playback";
import { Sheet } from "./Sheet";
import { CardArt } from "./CardArt";
import { bestCardLine, colorOf } from "./view";
import styles from "./StatsSheet.module.css";

interface Row {
  key: string;
  label: string;
  value: (p: PlayerStats) => number;
  sub?: (p: PlayerStats) => ReactNode;
}

const ROWS: Row[] = [
  { key: "turns", label: "Turns", value: (p) => p.turns },
  { key: "prizesTaken", label: "Prize cards taken", value: (p) => p.prizesTaken },
  { key: "knockOuts", label: "Knock Outs", value: (p) => p.knockOuts },
  { key: "damageDealt", label: "Damage dealt", value: (p) => p.damageDealt },
  {
    key: "biggestHit",
    label: "Biggest hit",
    value: (p) => p.biggestHit?.amount ?? 0,
    sub: (p) => (p.biggestHit ? `${p.biggestHit.attack} (${p.biggestHit.pokemon})` : null),
  },
  { key: "attacks", label: "Attacks", value: (p) => p.attacks },
  { key: "cardsDrawn", label: "Cards drawn", value: (p) => p.cardsDrawn },
  { key: "trainersPlayed", label: "Trainers played", value: (p) => p.trainersPlayed },
  { key: "energyAttached", label: "Energy attached", value: (p) => p.energyAttached },
  { key: "abilitiesUsed", label: "Abilities used", value: (p) => p.abilitiesUsed },
  { key: "retreats", label: "Retreats", value: (p) => p.retreats },
  { key: "pokemonPlayed", label: "Pokémon played", value: (p) => p.pokemonPlayed },
  { key: "evolutions", label: "Evolutions", value: (p) => p.evolutions },
];

const REASON = {
  prizes: "took all Prize cards",
  concede: "opponent conceded",
  other: "game over",
} as const;

export function StatsSheet() {
  const sh = usePlayback((s) => s.sheet);
  const replay = usePlayback((s) => s.replay);
  const closeSheet = usePlayback((s) => s.closeSheet);
  const open = sh?.kind === "stats";

  const stats = useMemo(() => (replay && open ? gameStats(replay) : null), [replay, open]);

  if (!open || !replay || !stats) return null;
  const [a, b] = stats.players;

  return (
    <Sheet
      title="Match stats"
      subtitle={`${stats.totalTurns} turns · ${stats.steps} steps`}
      onClose={closeSheet}
      footer={
        <>
          <span className="spacer" />
          <button type="button" className="btn" onClick={closeSheet}>
            Close
          </button>
        </>
      }
    >
      <div data-testid="stats-sheet">
        <p className={styles.result}>
          {stats.winner && stats.winReason
            ? `${stats.winner} wins · ${REASON[stats.winReason]}`
            : "No winner recorded"}
        </p>
        <h3 className={styles.h}>Best performing card</h3>
        <div className={styles.best}>
          {stats.best.map((b, i) => {
            const player = stats.players[i]!.player;
            return (
              <div
                key={player}
                className={styles.bestCard}
                data-testid="best-card"
                data-player={player}
                data-c={colorOf(replay, player)}
              >
                {b ? (
                  <>
                    <span className={styles.bestArt}>
                      <CardArt
                        name={b.pokemon}
                        size="thumb"
                        fill
                        fallback={<span className={styles.bestFb}>{b.pokemon}</span>}
                      />
                    </span>
                    <div className={styles.bestText}>
                      <span className={styles.bestPlayer}>{player}</span>
                      <b className={styles.bestName}>{b.pokemon}</b>
                      <span className={styles.bestLine}>{bestCardLine(b)}</span>
                      {b.topAttack ? (
                        <span className={styles.bestLine}>Mostly {b.topAttack}</span>
                      ) : null}
                    </div>
                  </>
                ) : (
                  <p className={styles.none}>{player}: none</p>
                )}
              </div>
            );
          })}
        </div>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Stat</th>
                {stats.players.map((p) => (
                  <th key={p.player} scope="col" data-c={colorOf(replay, p.player)}>
                    {p.player}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r) => {
                const va = r.value(a);
                const vb = r.value(b);
                return (
                  <tr key={r.key} data-testid="stats-row" data-stat={r.key}>
                    <th scope="row">{r.label}</th>
                    {[a, b].map((p, i) => {
                      const v = i === 0 ? va : vb;
                      const hi = v > (i === 0 ? vb : va);
                      const sub = r.sub?.(p);
                      return (
                        <td key={p.player} className={hi ? styles.hi : undefined}>
                          {v}
                          {sub ? <span className={styles.sub}>{sub}</span> : null}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <h3 className={styles.h}>Trainers played</h3>
        <div className={styles.lists}>
          {stats.players.map((p) => (
            <div key={p.player} className={styles.list} data-c={colorOf(replay, p.player)}>
              <h4>{p.player}</h4>
              {p.trainerCounts.length ? (
                <ul>
                  {p.trainerCounts.slice(0, 6).map((t) => (
                    <li key={t.name}>
                      {t.name} ×{t.count}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={styles.none}>None</p>
              )}
            </div>
          ))}
        </div>
      </div>
    </Sheet>
  );
}

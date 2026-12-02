// Post-game stats (pure counting over the parsed steps; no React, DOM or fetch).
import type { PlayerId, Replay } from "./types";

export interface PlayerStats {
  player: PlayerId;
  /** `turnStart` steps for this player (Setup excluded). */
  turns: number;
  /** 6 - prizesLeft in the last counted step's state (more reliable than summing takePrize lines). */
  prizesTaken: number;
  /** knockOut actions whose owner is the other player. */
  knockOuts: number;
  /** damageDealt in the last counted step's state. */
  damageDealt: number;
  attacks: number;
  /** Largest single attack damage; ties keep the first. */
  biggestHit: { amount: number; attack: string; pokemon: string } | null;
  /** Sum of `draw` counts (opening hand excluded). */
  cardsDrawn: number;
  /** playTrainer actions from hand. Trainer subtypes aren't known in lib. */
  trainersPlayed: number;
  /** Per trainer name, sorted by count desc then name. */
  trainerCounts: { name: string; count: number }[];
  /** Energy cards attached from hand. */
  energyAttached: number;
  abilitiesUsed: number;
  retreats: number;
  pokemonPlayed: number;
  evolutions: number;
  mostUsedAttack: { name: string; count: number } | null;
}

export interface GameStats {
  players: [PlayerStats, PlayerStats];
  winner: PlayerId | null;
  winReason: "prizes" | "concede" | "other" | null;
  totalTurns: number;
  steps: number;
}

const ENERGY = /Energy/;

function playerStats(replay: Replay, player: PlayerId, last: number): PlayerStats {
  const steps = replay.steps.slice(0, last + 1);
  const s: PlayerStats = {
    player,
    turns: 0,
    prizesTaken: 0,
    knockOuts: 0,
    damageDealt: 0,
    attacks: 0,
    biggestHit: null,
    cardsDrawn: 0,
    trainersPlayed: 0,
    trainerCounts: [],
    energyAttached: 0,
    abilitiesUsed: 0,
    retreats: 0,
    pokemonPlayed: 0,
    evolutions: 0,
    mostUsedAttack: null,
  };
  const trainers = new Map<string, number>();
  const attackCounts = new Map<string, number>();

  for (const { action: a } of steps) {
    switch (a.type) {
      case "turnStart":
        if (a.player === player && a.number > 0) s.turns++;
        break;
      case "knockOut":
        if (a.owner !== player) s.knockOuts++;
        break;
      case "attack":
        if (a.player !== player) break;
        s.attacks++;
        attackCounts.set(a.attack, (attackCounts.get(a.attack) ?? 0) + 1);
        if (a.damage > 0 && (!s.biggestHit || a.damage > s.biggestHit.amount)) {
          s.biggestHit = { amount: a.damage, attack: a.attack, pokemon: a.attacker };
        }
        break;
      case "draw":
        if (a.player === player) s.cardsDrawn += a.count;
        break;
      case "playTrainer":
        if (a.player === player && a.fromHand) {
          s.trainersPlayed++;
          trainers.set(a.card, (trainers.get(a.card) ?? 0) + 1);
        }
        break;
      case "attach":
        if (a.player === player && a.fromHand && ENERGY.test(a.card)) s.energyAttached++;
        break;
      case "ability":
        if (a.player === player) s.abilitiesUsed++;
        break;
      case "retreat":
        if (a.player === player) s.retreats++;
        break;
      case "playPokemon":
        if (a.player === player) s.pokemonPlayed++;
        break;
      case "evolve":
        if (a.player === player) s.evolutions++;
        break;
      default:
        break;
    }
  }

  const byCount = <T extends { name: string; count: number }>(x: T, y: T) =>
    y.count - x.count || x.name.localeCompare(y.name);
  s.trainerCounts = [...trainers].map(([name, count]) => ({ name, count })).sort(byCount);
  s.mostUsedAttack =
    [...attackCounts].map(([name, count]) => ({ name, count })).sort(byCount)[0] ?? null;

  const ps = steps.at(-1)?.state.players[player];
  if (ps) {
    s.prizesTaken = Math.max(0, Math.min(6, 6 - ps.prizesLeft));
    s.damageDealt = ps.damageDealt;
  }
  return s;
}

/** Stats over steps 0..upTo (default: the whole game). Never throws. */
export function gameStats(replay: Replay, upTo = replay.steps.length - 1): GameStats {
  const last = Math.min(replay.steps.length - 1, Math.max(0, Math.trunc(upTo) || 0));
  const [a, b] = replay.players;
  const players: [PlayerStats, PlayerStats] = [
    playerStats(replay, a, last),
    playerStats(replay, b, last),
  ];
  const state = replay.steps[last]?.state;
  const winner = state?.winner ?? null;
  let winReason: GameStats["winReason"] = null;
  if (winner) {
    const conceded = replay.steps.slice(0, last + 1).some((s) => s.action.type === "concede");
    const won = state?.players[winner];
    winReason = conceded ? "concede" : won && won.prizesLeft === 0 ? "prizes" : "other";
  }
  return {
    players,
    winner,
    winReason,
    totalTurns: players[0].turns + players[1].turns,
    steps: last + 1,
  };
}

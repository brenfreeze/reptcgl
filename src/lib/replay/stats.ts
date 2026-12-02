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

/**
 * A player's best performing card: the Pokémon (by name) whose attacks did the most. Each Knock
 * Out (and the Prize cards it gives) is credited to the last attack this turn by the other side.
 * A player who never attacked gets the Pokémon that used Abilities most, else their last Active.
 */
export interface BestCard {
  player: PlayerId;
  pokemon: string;
  /** Why this card: it attacked, it used Abilities, or it was simply in the Active Spot. */
  basis: "attacks" | "abilities" | "active";
  prizes: number;
  knockOuts: number;
  damage: number;
  attacks: number;
  abilities: number;
  /** Its attack used most (ties: the first used). */
  topAttack: string | null;
}

export interface GameStats {
  players: [PlayerStats, PlayerStats];
  /** Best performing card per player, in `players` order. */
  best: [BestCard | null, BestCard | null];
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

interface Tally {
  prizes: number;
  knockOuts: number;
  damage: number;
  attacks: number;
  abilities: number;
  moves: Map<string, number>;
  first: number;
}

/** Best performing card per player over steps 0..last (see BestCard). */
function bestCards(replay: Replay, last: number): Map<PlayerId, BestCard | null> {
  const byPlayer = new Map<PlayerId, Map<string, Tally>>(replay.players.map((p) => [p, new Map()]));
  const tally = (player: PlayerId, pokemon: string, at: number): Tally | null => {
    const m = byPlayer.get(player);
    if (!m) return null;
    let t = m.get(pokemon);
    if (!t) {
      t = {
        prizes: 0,
        knockOuts: 0,
        damage: 0,
        attacks: 0,
        abilities: 0,
        moves: new Map(),
        first: at,
      };
      m.set(pokemon, t);
    }
    return t;
  };
  // The attack whose Knock Outs and Prize cards are being credited (reset each turn).
  let credit: { player: PlayerId; pokemon: string } | null = null;
  for (let i = 0; i <= last; i++) {
    const a = replay.steps[i]?.action;
    if (!a) continue;
    switch (a.type) {
      case "turnStart":
        credit = null;
        break;
      case "attack": {
        const t = tally(a.player, a.attacker, i);
        if (!t) break;
        t.attacks++;
        t.damage += Math.max(0, a.damage);
        t.moves.set(a.attack, (t.moves.get(a.attack) ?? 0) + 1);
        credit = { player: a.player, pokemon: a.attacker };
        break;
      }
      case "ability": {
        const t = tally(a.player, a.pokemon, i);
        if (t) t.abilities++;
        break;
      }
      case "knockOut":
        if (credit && a.owner !== credit.player) {
          const t = tally(credit.player, credit.pokemon, i);
          if (t) t.knockOuts++;
        }
        break;
      case "takePrize":
        if (credit && a.player === credit.player) {
          const t = tally(credit.player, credit.pokemon, i);
          if (t) t.prizes += a.count;
        }
        break;
      default:
        break;
    }
  }

  const out = new Map<PlayerId, BestCard | null>();
  for (const player of replay.players) {
    const rows = [...(byPlayer.get(player) ?? new Map<string, Tally>())];
    const top = (moves: Map<string, number>) =>
      [...moves].sort((x, y) => y[1] - x[1])[0]?.[0] ?? null;
    const card = (pokemon: string, t: Tally, basis: BestCard["basis"]): BestCard => ({
      player,
      pokemon,
      basis,
      prizes: t.prizes,
      knockOuts: t.knockOuts,
      damage: t.damage,
      attacks: t.attacks,
      abilities: t.abilities,
      topAttack: top(t.moves),
    });
    const attackers = rows
      .filter(([, t]) => t.attacks > 0)
      .sort(
        ([, x], [, y]) =>
          y.prizes - x.prizes ||
          y.knockOuts - x.knockOuts ||
          y.damage - x.damage ||
          y.attacks - x.attacks ||
          x.first - y.first,
      );
    const users = rows
      .filter(([, t]) => t.abilities > 0)
      .sort(([, x], [, y]) => y.abilities - x.abilities || x.first - y.first);
    const [name, t] = attackers[0] ?? users[0] ?? [];
    if (name && t) {
      out.set(player, card(name, t, attackers[0] ? "attacks" : "abilities"));
      continue;
    }
    const active = replay.steps[last]?.state.players[player]?.active?.name;
    out.set(
      player,
      active
        ? card(
            active,
            {
              prizes: 0,
              knockOuts: 0,
              damage: 0,
              attacks: 0,
              abilities: 0,
              moves: new Map(),
              first: 0,
            },
            "active",
          )
        : null,
    );
  }
  return out;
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
  const best = bestCards(replay, last);
  return {
    players,
    best: [best.get(a) ?? null, best.get(b) ?? null],
    winner,
    winReason,
    totalTurns: players[0].turns + players[1].turns,
    steps: last + 1,
  };
}

"use client";

import { useMemo, useState } from "react";
import type { Focus, Pokemon } from "@/lib/replay";
import { CardArt } from "./CardArt";
import { usePreviewTrigger } from "./CardPreview";
import { EnergyIcon } from "./EnergyIcon";
import { ToolArt } from "./ToolArt";
import { attachedGroups, pokemonTooltip, splitName } from "./view";
import s from "./Board.module.css";
import tb from "./Table.module.css";

const cx = (...a: (string | false | undefined)[]) => a.filter(Boolean).join(" ");

interface Props {
  mon: Pokemon;
  zone: "active" | "bench";
  focus?: Focus;
  /** Set (possibly "") while this Pokémon is using an Ability. */
  ability?: string;
  /** The Ability is being used on this step (strong state); otherwise it was used earlier this turn. */
  abilityCurrent?: boolean;
}

export function PokemonCard({ mon, zone, focus, ability, abilityCurrent }: Props) {
  const { base, suffix } = splitName(mon.name);
  const tone = focus?.tone;
  const [hasArt, setHasArt] = useState(false);
  const attached = useMemo(() => attachedGroups(mon), [mon]);
  const { className: trig, ...preview } = usePreviewTrigger(
    mon.name,
    pokemonTooltip(mon),
    attached,
  );
  return (
    <div
      {...preview}
      className={cx(
        trig,
        s.card,
        hasArt && s.hasArt,
        zone === "active" && s.active,
        tone === "actor" && s.tAct,
        tone === "hit" && s.tHit,
        ability !== undefined && (abilityCurrent ? tb.abilityNow : tb.ability),
      )}
      data-testid="pokemon"
      data-zone={zone}
      data-uid={mon.uid}
      data-under={Math.min(mon.evolvedFrom.length, 2)}
      title={pokemonTooltip(mon)}
    >
      <span className={s.artLayer} aria-hidden="true">
        <CardArt name={mon.name} size="tile" fill onReady={setHasArt} />
      </span>
      {ability !== undefined ? (
        <span
          className={cx(tb.badge, !abilityCurrent && tb.badgeMuted)}
          data-testid="ability-badge"
          title={ability ? `Ability: ${ability}` : "Ability"}
        >
          {ability ? (
            <>
              <span className={tb.sr}>Ability: </span>
              {ability}
            </>
          ) : (
            "Ability"
          )}
        </span>
      ) : null}
      {tone === "hit" && focus?.amount ? <span className={s.hitpop}>−{focus.amount}</span> : null}
      <div className={cx(s.name, hasArt && s.srOnly)}>
        {base}
        {suffix ? (
          <>
            {" "}
            <i className={s.sfx}>{suffix}</i>
          </>
        ) : null}
      </div>
      <div className={s.mid}>
        {mon.conditions.length ? (
          <div className={s.conds}>
            {mon.conditions.map((c) => (
              <span key={c} className={s.cond}>
                {c}
              </span>
            ))}
          </div>
        ) : null}
        {mon.damage > 0 ? (
          <span className={s.dmg}>
            {mon.damage}
            <span className={s.srOnly}> damage</span>
          </span>
        ) : null}
      </div>
      {mon.tools.map((t, i) => (
        <ToolArt key={`tool-${t}-${i}`} card={t} index={i} />
      ))}
      {mon.energy.length ? (
        <div className={s.pips}>
          {mon.energy.map((e, i) => (
            <EnergyIcon key={`${e}-${i}`} card={e} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

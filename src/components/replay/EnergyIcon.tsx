import type { CSSProperties } from "react";
import { energyPip } from "./view";
import s from "./Energy.module.css";

const cx = (...a: (string | false | undefined)[]) => a.filter(Boolean).join(" ");

// Energy orbs: one sprite (public/energy-sprite.webp, the 1280×1698 sheet saved at half size).
// Each orb's centre on the full-size sheet, measured; the orbs are ~213px across.
const SHEET = { w: 1280, h: 1698 };
const ORB_CENTRES: Record<string, [number, number]> = {
  grass: [199, 209],
  fire: [640, 210],
  water: [1086.5, 213],
  fighting: [202.5, 640],
  colorless: [639.5, 635.5],
  metal: [1086, 634.5],
  lightning: [207.5, 1070],
  psychic: [641.5, 1071.5],
  darkness: [1086.5, 1070],
  dragon: [413.5, 1467.5],
  fairy: [857, 1468],
};
/** The part of each orb that fills the icon: just inside its edge. */
const SHOWN = 206;

/**
 * background-size/-position (in %, so any icon size works) that put one orb in the icon. The sheet
 * is scaled so SHOWN px fill the icon; a background-position of p% aligns the sheet's p% point
 * with the icon's p% point, so p = (½ − centre/SHOWN) ÷ (1 − sheet/SHOWN).
 */
export function orbStyle(type: string): CSSProperties | undefined {
  const c = ORB_CENTRES[type];
  if (!c) return undefined;
  const kx = SHEET.w / SHOWN;
  const ky = SHEET.h / SHOWN;
  const pct = (centre: number, k: number) =>
    `${(((0.5 - centre / SHOWN) / (1 - k)) * 100).toFixed(3)}%`;
  return {
    backgroundSize: `${(kx * 100).toFixed(3)}% ${(ky * 100).toFixed(3)}%`,
    backgroundPosition: `${pct(c[0], kx)} ${pct(c[1], ky)}`,
  };
}

const SPECIAL = <path d="M12 5L18.5 12L12 19L5.5 12Z" fill="currentColor" />;

/**
 * Small round Energy type icon. `card` is the full Energy card name (e.g. "Basic Fire Energy").
 * Basic Energy shows its type's orb from the sprite; special Energy an outlined diamond.
 */
export function EnergyIcon({ card }: { card: string }) {
  const p = energyPip(card);
  const type = p.color?.match(/--e-([a-z]+)\)/)?.[1];
  const orb = type ? orbStyle(type) : undefined;
  if (orb) {
    return (
      <span
        role="img"
        aria-label={p.title}
        title={p.title}
        className={cx(s.icon, s.orb)}
        data-type={type}
        style={{ "--c": p.color, ...orb } as CSSProperties}
      />
    );
  }
  return (
    <span
      role="img"
      aria-label={p.title}
      title={p.title}
      className={cx(s.icon, p.color === null && s.special, p.darkInk && s.dark)}
      style={p.color ? ({ "--c": p.color } as CSSProperties) : undefined}
    >
      <svg className={s.svg} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        {SPECIAL}
      </svg>
    </span>
  );
}

/** Small Pokémon Tool marker (a rounded square, so it never reads as an Energy). */
export function ToolIcon({ card }: { card: string }) {
  return (
    <span role="img" aria-label={`Tool: ${card}`} title={`Tool: ${card}`} className={s.tool}>
      <svg className={s.svg} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path
          d="M14.6 3.2a5.2 5.2 0 0 0-5.1 6.7L3.6 15.8a2.1 2.1 0 0 0 3 3l5.9-5.9a5.2 5.2 0 0 0 6.7-5.1l-3 1.9-2.6-.8-.8-2.6Z"
          fill="currentColor"
        />
      </svg>
    </span>
  );
}

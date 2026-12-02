import type { CSSProperties, ReactNode } from "react";
import { energyPip } from "./view";
import s from "./Energy.module.css";

const cx = (...a: (string | false | undefined)[]) => a.filter(Boolean).join(" ");

/** Simple original glyphs on a 24x24 grid. Fill/stroke use currentColor; "cut" details use the disc colour. */
const CUT = "var(--c)";
const GLYPHS: Record<string, ReactNode> = {
  grass: (
    <>
      <path d="M5.5 18.5C4.5 9.5 10 4.5 19.5 4.5C19.5 14 14.5 19 5.5 18.5Z" fill="currentColor" />
      <path d="M6 18L15 9" stroke={CUT} strokeWidth="1.6" strokeLinecap="round" fill="none" />
    </>
  ),
  fire: (
    <path
      d="M12.5 2.5C13 7 18.5 9.5 18.5 15A6.5 6.5 0 0 1 5.5 15C5.5 12 7.5 10.5 8.5 8C9.5 9.5 10 10 11 10C11.5 7.5 11 5 12.5 2.5Z"
      fill="currentColor"
    />
  ),
  water: (
    <path
      d="M12 3C14 8 18.5 10.5 18.5 15.5A6.5 6.5 0 0 1 5.5 15.5C5.5 10.5 10 8 12 3Z"
      fill="currentColor"
    />
  ),
  lightning: <path d="M14 2.5L5.5 13.5H11L9.5 21.5L18.5 10H13Z" fill="currentColor" />,
  psychic: (
    <>
      <path d="M2.5 12C6 6.5 18 6.5 21.5 12C18 17.5 6 17.5 2.5 12Z" fill="currentColor" />
      <circle cx="12" cy="12" r="3.6" fill={CUT} />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" />
    </>
  ),
  fighting: (
    <>
      <rect x="4.5" y="9" width="15" height="11" rx="4" fill="currentColor" />
      {[7.3, 10.8, 14.3, 17.5].map((x, i) => (
        <circle
          key={x}
          cx={x}
          cy={8.6 + (i === 0 || i === 3 ? 0.8 : 0)}
          r="2.5"
          fill="currentColor"
        />
      ))}
      <path
        d="M9 9.8V13M12.5 9.8V13M16 10.2V13M7 17H14.5"
        stroke={CUT}
        strokeWidth="1.2"
        strokeLinecap="round"
        fill="none"
      />
    </>
  ),
  darkness: <path d="M15.5 3.5A9 9 0 1 0 20.5 15.5A7.2 7.2 0 0 1 15.5 3.5Z" fill="currentColor" />,
  metal: (
    <>
      <path d="M12 2.8L20 7.4V16.6L12 21.2L4 16.6V7.4Z" fill="currentColor" />
      <path d="M12 7L16 9.3V14.7L12 17L8 14.7V9.3Z" fill={CUT} />
    </>
  ),
  dragon: (
    <path
      d="M4 3.5C4.5 11 8 16.5 13 20.5C10.5 15 9.5 9 8.5 3.5ZM9.8 3C11 10 14 15 19.5 18C16.5 13 15.5 8 14.5 3ZM15.5 3C16.3 7 18.3 10 21 11.5C20.3 8 20 5.5 19.5 3Z"
      fill="currentColor"
    />
  ),
  fairy: (
    <>
      {[0, 72, 144, 216, 288].map((a) => (
        <circle
          key={a}
          cx={12 + 5.2 * Math.sin((a * Math.PI) / 180)}
          cy={12 - 5.2 * Math.cos((a * Math.PI) / 180)}
          r="3.4"
          fill="currentColor"
        />
      ))}
      <circle cx="12" cy="12" r="2.2" fill={CUT} />
    </>
  ),
  colorless: (
    <path
      d="M12 2.5C12.9 8.3 15.7 11.1 21.5 12C15.7 12.9 12.9 15.7 12 21.5C11.1 15.7 8.3 12.9 2.5 12C8.3 11.1 11.1 8.3 12 2.5Z"
      fill="currentColor"
    />
  ),
};

const SPECIAL = <path d="M12 5L18.5 12L12 19L5.5 12Z" fill="currentColor" />;

/** Small round Energy type icon. `card` is the full Energy card name (e.g. "Basic Fire Energy"). */
export function EnergyIcon({ card }: { card: string }) {
  const p = energyPip(card);
  const type = p.color?.match(/--e-([a-z]+)\)/)?.[1];
  const glyph = type ? GLYPHS[type] : undefined;
  return (
    <span
      role="img"
      aria-label={p.title}
      title={p.title}
      className={cx(s.icon, p.color === null && s.special, p.darkInk && s.dark)}
      style={p.color ? ({ "--c": p.color } as CSSProperties) : undefined}
    >
      <svg className={s.svg} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        {p.color === null ? SPECIAL : (glyph ?? null)}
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

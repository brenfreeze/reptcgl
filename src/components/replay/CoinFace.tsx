import { useId } from "react";

type Kind = "heads" | "tails" | "none";

const CX = 50;
function burst(points: number, outer: number, inner: number): string {
  const pts: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (Math.PI * i) / points - Math.PI / 2;
    pts.push(`${(CX + r * Math.cos(a)).toFixed(2)},${(CX + r * Math.sin(a)).toFixed(2)}`);
  }
  return pts.join(" ");
}
const BURST = burst(12, 35, 27);
const BOLT = "M57 22 L36 52 H47.5 L42 76 L65 44 H53 Z";

/** Original coin artwork (inline SVG). Heads: embossed bolt-in-burst on gold. Tails: concentric rings on steel. */
export function CoinFace({ kind }: { kind: Kind }) {
  const id = useId().replace(/:/g, "");
  const p = (n: string) => `${id}-${n}`;
  const gold = kind === "heads";
  const c = gold
    ? { hi: "#fff3b8", mid: "#e5b93c", lo: "#8d6414", ink: "#5c3f08", field: "#d9a92c" }
    : kind === "tails"
      ? { hi: "#f4f7fb", mid: "#aeb8c6", lo: "#5d6877", ink: "#2c3542", field: "#9aa5b4" }
      : { hi: "#eceff3", mid: "#9aa3ae", lo: "#59616c", ink: "#2f353d", field: "#8a939e" };
  const letter = kind === "heads" ? "H" : kind === "tails" ? "T" : "?";
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={p("rim")} x1="0.15" y1="0" x2="0.85" y2="1">
          <stop offset="0" stopColor={c.hi} />
          <stop offset="0.5" stopColor={c.mid} />
          <stop offset="1" stopColor={c.lo} />
        </linearGradient>
        <linearGradient id={p("rimr")} x1="0.85" y1="1" x2="0.15" y2="0">
          <stop offset="0" stopColor={c.hi} />
          <stop offset="0.5" stopColor={c.mid} />
          <stop offset="1" stopColor={c.lo} />
        </linearGradient>
        <radialGradient id={p("field")} cx="0.38" cy="0.32" r="0.85">
          <stop offset="0" stopColor={c.hi} stopOpacity="0.9" />
          <stop offset="0.45" stopColor={c.field} />
          <stop offset="1" stopColor={c.lo} />
        </radialGradient>
      </defs>
      {/* outer rim, bevelled */}
      <circle cx="50" cy="50" r="49" fill={`url(#${p("rim")})`} />
      <circle cx="50" cy="50" r="45.5" fill={`url(#${p("rimr")})`} />
      {/* reeded ticks */}
      <circle
        cx="50"
        cy="50"
        r="47.3"
        fill="none"
        stroke={c.ink}
        strokeOpacity="0.45"
        strokeWidth="2.6"
        strokeDasharray="1.1 2.1"
      />
      <circle cx="50" cy="50" r="43.5" fill={`url(#${p("field")})`} />
      <circle
        cx="50"
        cy="50"
        r="43"
        fill="none"
        stroke={c.ink}
        strokeOpacity="0.5"
        strokeWidth="1"
      />
      {kind === "heads" && (
        <>
          <polygon points={BURST} transform="translate(1.6 2)" fill={c.ink} opacity="0.55" />
          <polygon
            points={BURST}
            fill={`url(#${p("rim")})`}
            stroke={c.hi}
            strokeWidth="0.8"
            strokeLinejoin="round"
          />
          <circle cx="50" cy="50" r="23" fill={`url(#${p("rimr")})`} />
          <circle cx="50" cy="50" r="20.6" fill={c.ink} fillOpacity="0.88" />
          <path d={BOLT} transform="translate(1.4 1.8)" fill="#000" opacity="0.5" />
          <path
            d={BOLT}
            fill={`url(#${p("rim")})`}
            stroke={c.hi}
            strokeWidth="0.9"
            strokeLinejoin="round"
          />
        </>
      )}
      {kind === "tails" && (
        <>
          {[38, 32, 26, 20].map((r, i) => (
            <g key={r}>
              <circle
                cx="50"
                cy="50"
                r={r}
                fill="none"
                stroke={c.ink}
                strokeOpacity="0.55"
                strokeWidth="2.2"
              />
              <circle
                cx="50"
                cy="50"
                r={r - 1.6}
                fill="none"
                stroke={c.hi}
                strokeOpacity={0.75 - i * 0.1}
                strokeWidth="1"
              />
            </g>
          ))}
          <path
            d="M50 35 L65 50 L50 65 L35 50 Z"
            transform="translate(1 1.4)"
            fill="#000"
            opacity="0.4"
          />
          <path
            d="M50 35 L65 50 L50 65 L35 50 Z"
            fill={`url(#${p("rim")})`}
            stroke={c.hi}
            strokeWidth="0.8"
          />
        </>
      )}
      {kind === "tails" && (
        <text
          x="50"
          y="56"
          textAnchor="middle"
          fontSize="15"
          fontWeight="800"
          fill={c.ink}
          style={{ fontFamily: "var(--font-display), system-ui, sans-serif" }}
        >
          T
        </text>
      )}
      {kind === "none" && (
        <>
          <circle
            cx="50"
            cy="50"
            r="30"
            fill="none"
            stroke={c.ink}
            strokeOpacity="0.5"
            strokeWidth="2"
            strokeDasharray="3 4"
          />
          <text
            x="50"
            y="64"
            textAnchor="middle"
            fontSize="44"
            fontWeight="800"
            fill={c.ink}
            style={{ fontFamily: "var(--font-display), system-ui, sans-serif" }}
          >
            ?
          </text>
        </>
      )}
      {kind === "heads" && (
        <text
          x="50"
          y="91"
          textAnchor="middle"
          fontSize="12"
          fontWeight="800"
          fill={c.ink}
          stroke={c.hi}
          strokeOpacity="0.6"
          strokeWidth="0.35"
          style={{ fontFamily: "var(--font-display), system-ui, sans-serif" }}
        >
          {letter}
        </text>
      )}
    </svg>
  );
}

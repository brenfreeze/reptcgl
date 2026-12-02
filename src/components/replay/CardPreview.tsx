"use client";
// One floating preview for the whole board: hover (desktop, ~250ms) or long-press (touch, ~450ms)
// on anything wired with usePreviewTrigger shows the high-res card art, or text when none exists.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { useCardImage } from "@/lib/cards/client";
import { CardArt } from "./CardArt";
import type { AttachedGroup } from "./view";
import s from "./CardPreview.module.css";

interface Target {
  name: string;
  detail?: string;
  /** A Pokémon's attached cards and the ones it evolved from, shown under its art. */
  attached?: AttachedGroup[];
  /** The trigger element; the panel is placed against its current position. */
  el: HTMLElement;
  owner: object;
  /** Shown by keyboard focus: it stays open (and follows the element) while the page scrolls. */
  byFocus?: boolean;
}
interface Api {
  show: (t: Target) => void;
  /** `soon`: a preview with attached cards waits a moment, so the pointer can move onto it. */
  hide: (owner?: object, soon?: boolean) => void;
}

const Ctx = createContext<Api | null>(null);

const HOVER_MS = 250;
/** Time to cross from a Pokémon to its preview before it closes. */
const LINGER_MS = 220;
const PRESS_MS = 450;
const MARGIN = 8;
const GAP = 10;

export function CardPreviewProvider({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<Target | null>(null);
  const targetRef = useRef<Target | null>(null);
  const linger = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hold = useCallback(() => {
    if (linger.current) clearTimeout(linger.current);
    linger.current = null;
  }, []);
  const show = useCallback(
    (t: Target) => {
      hold();
      targetRef.current = t;
      setTarget(t);
    },
    [hold],
  );
  const hide = useCallback(
    (owner?: object, soon?: boolean) => {
      if (owner && targetRef.current?.owner !== owner) return;
      hold();
      const close = () => {
        if (owner && targetRef.current?.owner !== owner) return;
        targetRef.current = null;
        setTarget(null);
      };
      if (soon && targetRef.current?.attached?.length)
        linger.current = setTimeout(close, LINGER_MS);
      else close();
    },
    [hold],
  );
  const api = useMemo(() => ({ show, hide }), [show, hide]);
  useEffect(() => hold, [hold]);

  useEffect(() => {
    if (!target) return;
    const off = () => hide();
    // Taps and clicks inside the preview (its attached cards) keep it open.
    const onDown = (e: Event) => {
      if (e.target instanceof Element && e.target.closest("[data-preview-panel]")) return;
      off();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") off();
    };
    // Focusing a card can scroll it into view: a keyboard preview follows it instead of closing.
    const onScroll = () => (target.byFocus ? setTarget({ ...target }) : off());
    document.addEventListener("keydown", onKey);
    // A preview with attached cards can be hovered: it closes once the pointer is on neither it
    // nor its Pokémon (after LINGER_MS, enough to cross the gap between them).
    const onMove = (e: Event) => {
      if (!target.attached?.length || target.byFocus) return;
      if ((e as globalThis.PointerEvent).pointerType === "touch") return;
      const el = e.target instanceof Element ? e.target : null;
      if (el && (el.closest("[data-preview-panel]") || target.el.contains(el))) hold();
      else if (!linger.current) hide(undefined, true);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("pointermove", onMove);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", off);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("pointermove", onMove);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", off);
    };
  }, [target, hide, hold]);

  return (
    <Ctx.Provider value={api}>
      {children}
      {target ? (
        <Panel
          key={target.name}
          target={target}
          onEnter={hold}
          onLeave={() => hide(target.owner)}
        />
      ) : null}
    </Ctx.Provider>
  );
}

// The attached-cards strip under the art: COLS thumbnails a row, each group under its own label.
const COLS = 4;
const PAD = 8;
const THUMB_GAP = 6;
const LABEL_H = 18;

/** Panel height at width `w`: the card, plus the attached strip when there is one. */
function panelHeight(w: number, groups: readonly AttachedGroup[]): number {
  const card = (w * 88) / 63;
  if (groups.length === 0) return card;
  const thumbH = (((w - 2 * PAD - (COLS - 1) * THUMB_GAP) / COLS) * 88) / 63;
  const strip = groups.reduce((sum, g) => {
    const rows = Math.ceil(g.cards.length / COLS);
    return sum + LABEL_H + rows * thumbH + (rows - 1) * THUMB_GAP;
  }, 0);
  return card + strip + PAD * (groups.length + 1);
}

function Panel({
  target,
  onEnter,
  onLeave,
}: {
  target: Target;
  onEnter: () => void;
  onLeave: () => void;
}) {
  // An attached card being looked at: it takes the big slot until the pointer leaves the strip.
  const [peek, setPeek] = useState<string | null>(null);
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const groups = target.attached ?? [];
  // As wide as fits (300px at most), narrower when a tall attached strip needs the height.
  let w = Math.min(300, vw - 2 * MARGIN);
  while (w > 160 && panelHeight(w, groups) > vh - 2 * MARGIN) w -= 10;
  const h = Math.min(panelHeight(w, groups), vh - 2 * MARGIN);
  const rect = target.el.getBoundingClientRect();
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  let left: number;
  let top: number;
  if (rect.right + GAP + w <= vw - MARGIN) {
    left = rect.right + GAP;
    top = clamp(rect.top + rect.height / 2 - h / 2, MARGIN, vh - h - MARGIN);
  } else if (rect.left - GAP - w >= MARGIN) {
    left = rect.left - GAP - w;
    top = clamp(rect.top + rect.height / 2 - h / 2, MARGIN, vh - h - MARGIN);
  } else {
    left = clamp(rect.left + rect.width / 2 - w / 2, MARGIN, vw - w - MARGIN);
    top = rect.top - GAP - h >= MARGIN ? rect.top - GAP - h : rect.bottom + GAP;
    top = clamp(top, MARGIN, vh - h - MARGIN);
  }
  const shown = peek ?? target.name;
  const textual = <div className={s.text}>{peek ?? target.detail ?? target.name}</div>;
  const interactive = groups.length > 0;
  return (
    <div
      className={`${s.panel} ${interactive ? s.interactive : ""}`}
      style={{ left, top, width: w }}
      role="img"
      aria-label={`Preview: ${target.name}${attachedLabel(groups)}`}
      data-preview-panel=""
      data-showing={shown}
      onPointerEnter={interactive ? onEnter : undefined}
      onPointerLeave={(e) => {
        if (interactive && e.pointerType !== "touch") onLeave();
      }}
      // Don't take focus from the Pokémon (its blur would close this).
      onPointerDown={(e) => e.preventDefault()}
    >
      <div className={s.main}>
        <CardArt key={shown} name={shown} size="preview" fallback={textual} />
        <PreviewCredit name={shown} />
      </div>
      {groups.length > 0 ? (
        <div
          className={s.attached}
          data-testid="preview-attached"
          onPointerLeave={(e) => {
            if (e.pointerType !== "touch") setPeek(null);
          }}
        >
          {groups.map((g) => (
            <div key={g.label} className={s.group} data-group={g.label}>
              <span className={s.groupLabel}>{g.label}</span>
              <div className={s.thumbs}>
                {g.cards.map((c) => (
                  <span
                    key={c.name}
                    className={s.thumb}
                    title={c.name}
                    data-active={peek === c.name || undefined}
                    onPointerEnter={(e) => {
                      if (e.pointerType !== "touch") setPeek(c.name);
                    }}
                    // Touch: tap to look, tap again to go back to the Pokémon.
                    onPointerDown={(e) => {
                      if (e.pointerType === "touch") setPeek((p) => (p === c.name ? null : c.name));
                    }}
                  >
                    <CardArt
                      name={c.name}
                      size="thumb"
                      fill
                      fallback={<span className={s.thumbText}>{c.name}</span>}
                    />
                    {c.count > 1 ? <span className={s.count}>×{c.count}</span> : null}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

const attachedLabel = (groups: readonly AttachedGroup[]) =>
  groups.length
    ? `; ${groups
        .map(
          (g) =>
            `${g.label}: ${g.cards.map((c) => (c.count > 1 ? `${c.name} ×${c.count}` : c.name)).join(", ")}`,
        )
        .join("; ")}`
    : "";

/** Credit fallback art sources other than TCGdex. */
function PreviewCredit({ name }: { name: string }) {
  const image = useCardImage(name);
  if (image?.source !== "limitless") return null;
  return <span className={s.credit}>Image: Limitless TCG</span>;
}

/**
 * Handlers that show the shared preview for `name` (with optional text detail): hover, long-press,
 * or keyboard focus. Named cards become tab stops; Enter or Space re-opens a preview closed with Esc.
 */
export function usePreviewTrigger(
  name: string | null,
  detail?: string,
  attached?: AttachedGroup[],
) {
  const api = useContext(Ctx);
  const [owner] = useState(() => ({}));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touched = useRef(false);

  const clear = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  useEffect(
    () => () => {
      clear();
      api?.hide(owner);
    },
    [api, clear, owner],
  );

  const arm = (el: HTMLElement, ms: number) => {
    clear();
    if (!api || !name) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      api.show({ name, detail, attached, el, owner });
    }, ms);
  };
  const showNow = (el: HTMLElement) => {
    clear();
    if (api && name) api.show({ name, detail, attached, el, owner, byFocus: true });
  };

  return {
    className: s.trigger,
    tabIndex: name ? 0 : undefined,
    "data-preview": name ? "" : undefined,
    onFocus: (e: FocusEvent<HTMLElement>) => {
      // Keyboard focus only: a mouse click focuses too, and hover already handles that.
      if (e.currentTarget.matches(":focus-visible")) showNow(e.currentTarget);
    },
    onBlur: () => {
      clear();
      api?.hide(owner);
    },
    onKeyDown: (e: ReactKeyboardEvent<HTMLElement>) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      showNow(e.currentTarget);
    },
    onPointerEnter: (e: PointerEvent<HTMLElement>) => {
      if (e.pointerType === "touch") return;
      touched.current = false;
      arm(e.currentTarget, HOVER_MS);
    },
    onPointerLeave: (e: PointerEvent<HTMLElement>) => {
      if (e.pointerType === "touch") return;
      clear();
      api?.hide(owner, true);
    },
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.pointerType !== "touch") return;
      touched.current = true;
      arm(e.currentTarget, PRESS_MS);
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => {
      if (e.pointerType === "touch") clear();
    },
    onPointerCancel: clear,
    onContextMenu: (e: React.MouseEvent) => {
      if (touched.current) e.preventDefault();
    },
  };
}

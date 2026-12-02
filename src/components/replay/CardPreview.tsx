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
import s from "./CardPreview.module.css";

interface Target {
  name: string;
  detail?: string;
  /** The trigger element; the panel is placed against its current position. */
  el: HTMLElement;
  owner: object;
  /** Shown by keyboard focus: it stays open (and follows the element) while the page scrolls. */
  byFocus?: boolean;
}
interface Api {
  show: (t: Target) => void;
  hide: (owner?: object) => void;
}

const Ctx = createContext<Api | null>(null);

const HOVER_MS = 250;
const PRESS_MS = 450;
const MARGIN = 8;
const GAP = 10;

export function CardPreviewProvider({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<Target | null>(null);
  const targetRef = useRef<Target | null>(null);
  const show = useCallback((t: Target) => {
    targetRef.current = t;
    setTarget(t);
  }, []);
  const hide = useCallback((owner?: object) => {
    if (owner && targetRef.current?.owner !== owner) return;
    targetRef.current = null;
    setTarget(null);
  }, []);
  const api = useMemo(() => ({ show, hide }), [show, hide]);

  useEffect(() => {
    if (!target) return;
    const off = () => hide();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") off();
    };
    // Focusing a card can scroll it into view: a keyboard preview follows it instead of closing.
    const onScroll = () => (target.byFocus ? setTarget({ ...target }) : off());
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", off);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", off);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", off);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", off);
    };
  }, [target, hide]);

  return (
    <Ctx.Provider value={api}>
      {children}
      {target ? <Panel target={target} /> : null}
    </Ctx.Provider>
  );
}

function Panel({ target }: { target: Target }) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const w = Math.min(300, vw - 2 * MARGIN, ((vh - 2 * MARGIN) * 63) / 88);
  const h = (w * 88) / 63;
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
  const textual = <div className={s.text}>{target.detail ?? target.name}</div>;
  return (
    <div
      className={s.panel}
      style={{ left, top, width: w }}
      role="img"
      aria-label={`Preview: ${target.name}`}
    >
      <CardArt name={target.name} size="preview" fallback={textual} />
      <PreviewCredit name={target.name} />
    </div>
  );
}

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
export function usePreviewTrigger(name: string | null, detail?: string) {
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
      api.show({ name, detail, el, owner });
    }, ms);
  };
  const showNow = (el: HTMLElement) => {
    clear();
    if (api && name) api.show({ name, detail, el, owner, byFocus: true });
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
      api?.hide(owner);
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

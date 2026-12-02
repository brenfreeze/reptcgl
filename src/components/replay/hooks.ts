"use client";
// Page-level behavior owned by the shell: playback timer, keyboard shortcuts, global paste, share links.
import { useEffect } from "react";
import { decodeLog, payloadFromHash } from "@/lib/share/link";
import { usePlayback } from "@/stores/playback";
import { stepDelayMs } from "./view";

/** Advance one step at a time while playing, pausing longer on turns, attacks and KOs. */
export function usePlaybackTimer() {
  const playing = usePlayback((s) => s.playing);
  const cursor = usePlayback((s) => s.cursor);
  const speed = usePlayback((s) => s.speed);
  const replay = usePlayback((s) => s.replay);
  const advance = usePlayback((s) => s.advance);

  useEffect(() => {
    if (!playing || !replay) return;
    const step = replay.steps[cursor];
    if (!step) return;
    const id = window.setTimeout(advance, stepDelayMs(step.action, speed));
    return () => window.clearTimeout(id);
  }, [playing, cursor, speed, replay, advance]);
}

const isTypingTarget = (t: EventTarget | null) =>
  t instanceof HTMLElement &&
  (t.isContentEditable || !!t.closest("input, textarea, select, [contenteditable='true']"));

/** ←/→ step, Shift+←/→ turn, Home/End, Space play/pause (PRD §7.4). Sheets handle their own Esc. */
export function useReplayKeyboard() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = usePlayback.getState();
      if (!s.replay || s.sheet || e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;
      const last = s.replay.steps.length - 1;
      switch (e.key) {
        case "ArrowLeft":
          e.preventDefault();
          if (e.shiftKey) s.turnBy(-1);
          else s.stepBy(-1);
          break;
        case "ArrowRight":
          e.preventDefault();
          if (e.shiftKey) s.turnBy(1);
          else s.stepBy(1);
          break;
        case "Home":
          e.preventDefault();
          s.seek(0);
          break;
        case "End":
          e.preventDefault();
          s.seek(last);
          break;
        case " ":
          // On a focused button, Space already activates it; on a focused card it opens the preview.
          if (e.target instanceof HTMLElement && e.target.closest("button, [data-preview]")) return;
          e.preventDefault();
          s.togglePlay();
          break;
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
}

/** Text that looks like a TCG Live battle log (old "Turn # N" or current "X's Turn" headers). */
export const LOOKS_LIKE_LOG = /Turn # \d+|opening hand|^.+'s Turn\s*$/m;

/** Pasting a log anywhere on the page (outside text fields) loads it (PRD §7.5). */
export function useGlobalPaste() {
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const s = usePlayback.getState();
      if (s.sheet?.kind === "paste") return;
      const text = e.clipboardData?.getData("text") ?? "";
      if (!LOOKS_LIKE_LOG.test(text)) return;
      e.preventDefault();
      const error = s.load(text);
      if (error) s.openSheet({ kind: "paste", text, error });
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, []);
}

/**
 * Share links: on load (and when the hash changes), a `#log=…` fragment is decoded and loaded.
 * With no replay and no link, the paste dialog opens. Loading any other log drops the fragment,
 * so the address bar never points at a different game than the one on screen.
 */
export function useShareLink() {
  useEffect(() => {
    let alive = true;
    let shared: string | null = null;
    const open = async () => {
      const payload = payloadFromHash(window.location.hash);
      const st = usePlayback.getState();
      if (!payload) {
        if (!st.replay && !st.sheet) st.openSheet({ kind: "paste" });
        return;
      }
      const text = await decodeLog(payload);
      if (!alive) return;
      if (text === null) {
        usePlayback.getState().openSheet({
          kind: "paste",
          error:
            "This share link is damaged or incomplete. Ask for the link again, or paste the log.",
        });
        return;
      }
      shared = text;
      const err = usePlayback.getState().load(text);
      if (err) usePlayback.getState().openSheet({ kind: "paste", text, error: err });
    };
    void open();
    const unsub = usePlayback.subscribe((s, prev) => {
      if (s.source === prev.source || !s.source || s.source.text === shared) return;
      if (payloadFromHash(window.location.hash)) {
        shared = null;
        history.replaceState(history.state, "", window.location.pathname + window.location.search);
      }
    });
    const onHash = () => void open();
    window.addEventListener("hashchange", onHash);
    return () => {
      alive = false;
      unsub();
      window.removeEventListener("hashchange", onHash);
    };
  }, []);
}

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

/** A replay opened from a short link (`/r/<id>`): its log, or a miss. */
export type SharedInit = { id: string; text: string } | { id: string; missing: true };

/**
 * Share links. A short link (`/r/<id>`) arrives with its log from the server; a `#log=…` link is
 * decoded here, on load and when the hash changes. With neither and nothing loaded, the paste
 * dialog opens. Loading any other log takes the address bar back to `/replay`, so it never points
 * at a different game than the one on screen.
 */
export function useShareLink(initial?: SharedInit) {
  useEffect(() => {
    let alive = true;
    let shared: string | null = null;
    const show = (text: string) => {
      shared = text;
      const err = usePlayback.getState().load(text);
      if (err) usePlayback.getState().openSheet({ kind: "paste", text, error: err });
    };
    const open = async () => {
      if (initial) {
        if ("text" in initial) show(initial.text);
        else
          usePlayback.getState().openSheet({
            kind: "paste",
            error: "This replay link doesn't exist (or was mistyped). Paste the log instead.",
          });
        return;
      }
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
      show(text);
    };
    void open();
    const unsub = usePlayback.subscribe((s, prev) => {
      if (s.source === prev.source || !s.source || s.source.text === shared) return;
      const { pathname, search, hash } = window.location;
      if (pathname.startsWith("/r/") || payloadFromHash(hash)) {
        shared = null;
        history.replaceState(
          history.state,
          "",
          pathname.startsWith("/r/") ? "/replay" : pathname + search,
        );
      }
    });
    const onHash = () => {
      if (!initial) void open();
    };
    window.addEventListener("hashchange", onHash);
    return () => {
      alive = false;
      unsub();
      window.removeEventListener("hashchange", onHash);
    };
  }, [initial]);
}

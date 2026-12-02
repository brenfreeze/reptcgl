"use client";
// Page-level behavior owned by the shell: playback timer, keyboard shortcuts, global paste, opening
// logs (stored under a short link) and keeping the address bar on the game being shown.
import { useRouter } from "next/navigation";
import { useCallback, useEffect } from "react";
import { createShareId } from "@/lib/share/client";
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
      // A dialog that isn't one of the store's sheets (Feedback) owns its keys too.
      if (e.target instanceof HTMLElement && e.target.closest('[role="dialog"]')) return;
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

/**
 * Open a pasted log: show it at once (on /replay), and store it on the server. When the id comes
 * back the address bar becomes /r/<id> (useReplayAddress). The sample isn't stored. Offline or
 * without a database it stays a local replay on /replay. Returns a parse error, or null.
 */
export function useOpenLog() {
  const router = useRouter();
  return useCallback(
    (text: string, opts: { isSample?: boolean } = {}): string | null => {
      const err = usePlayback.getState().load(text, { isSample: opts.isSample });
      if (err) return err;
      if (!isReplayPath(window.location.pathname)) router.push("/replay");
      if (!opts.isSample) {
        void createShareId(text).then((id) => {
          if (id) usePlayback.getState().setShareId(text, id);
        });
      }
      return null;
    },
    [router],
  );
}

const isReplayPath = (p: string) => p === "/replay" || p.startsWith("/r/");

/**
 * The address bar follows the loaded game: /r/<id> once it's stored, the #log= link it was opened
 * from, or plain /replay for a local replay. history.replaceState, not a navigation, so the board
 * never reloads; Next keeps its router in sync with it.
 */
export function useReplayAddress() {
  const source = usePlayback((s) => s.source);
  useEffect(() => {
    if (!source || !isReplayPath(window.location.pathname)) return;
    const { pathname, hash } = window.location;
    const want = source.shareId ? `/r/${source.shareId}` : source.hashLink ? null : "/replay";
    if (want && pathname + hash !== want) history.replaceState(history.state, "", want);
  }, [source]);
}

/** Paste a log anywhere on the page (outside text fields) to open it. */
export function useGlobalPaste(open: (text: string) => string | null) {
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const s = usePlayback.getState();
      if (s.sheet?.kind === "paste") return;
      const text = e.clipboardData?.getData("text") ?? "";
      if (!LOOKS_LIKE_LOG.test(text)) return;
      e.preventDefault();
      const error = open(text);
      if (error) s.openSheet({ kind: "paste", text, error });
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [open]);
}

/** A replay opened from a short link (`/r/<id>`): its log, or a miss. */
export type SharedInit = { id: string; text: string } | { id: string; missing: true };

/**
 * Opening links. A short link (`/r/<id>`) arrives with its log from the server; a long `#log=…`
 * link is decoded here, on load and when the hash changes. With neither and nothing loaded, the
 * paste dialog opens. A log already on screen (just pasted, now at its /r/ address) isn't reloaded.
 */
export function useShareLink(initial?: SharedInit) {
  useEffect(() => {
    let alive = true;
    const open = async () => {
      const st = usePlayback.getState();
      if (initial) {
        if (!("text" in initial)) {
          st.openSheet({
            kind: "paste",
            error: "This replay link doesn't exist (or was mistyped). Paste the log instead.",
          });
        } else if (st.source?.text === initial.text) {
          st.setShareId(initial.text, initial.id);
        } else {
          const err = st.load(initial.text, { shareId: initial.id });
          if (err) st.openSheet({ kind: "paste", text: initial.text, error: err });
        }
        return;
      }
      const payload = payloadFromHash(window.location.hash);
      if (!payload) {
        if (!st.replay && !st.sheet) st.openSheet({ kind: "paste" });
        return;
      }
      const text = await decodeLog(payload);
      if (!alive) return;
      const now = usePlayback.getState();
      if (text === null) {
        now.openSheet({
          kind: "paste",
          error:
            "This share link is damaged or incomplete. Ask for the link again, or paste the log.",
        });
        return;
      }
      const err = now.load(text, { hashLink: true });
      if (err) now.openSheet({ kind: "paste", text, error: err });
    };
    void open();
    const onHash = () => {
      if (!initial) void open();
    };
    window.addEventListener("hashchange", onHash);
    return () => {
      alive = false;
      window.removeEventListener("hashchange", onHash);
    };
  }, [initial]);
}

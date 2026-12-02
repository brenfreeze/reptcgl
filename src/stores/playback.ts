// Playback UI state (PRD §4: Zustand for cursor, playing, speed, flipped).
// The Replay itself is immutable: the store only holds a reference to it.
import { create } from "zustand";
import { isParseError, parseReplay, type PlayerId, type Replay } from "@/lib/replay";

export type Speed = 0.5 | 1 | 2 | 4;
export const SPEEDS: readonly Speed[] = [0.5, 1, 2, 4];

export type Pile = "discard" | "lostZone";
export type Sheet =
  | { kind: "paste"; text?: string; error?: string }
  | { kind: "pile"; owner: PlayerId; pile: Pile }
  | { kind: "read"; player: PlayerId }
  | { kind: "report" }
  | { kind: "stats" };

export interface Source {
  text: string;
  isSample: boolean;
  shareId: string | null;
  hashLink: boolean;
}

export interface LoadOptions {
  isSample?: boolean;
  shareId?: string | null;
  hashLink?: boolean;
}

export interface PlaybackState {
  replay: Replay | null;
  /**
   * Where the loaded log came from. `shareId`: its stored copy (`/r/<id>`), once the server has
   * one. `hashLink`: opened from a long `#log=` link (the address bar keeps that link).
   */
  source: Source | null;
  cursor: number;
  playing: boolean;
  speed: Speed;
  flipped: boolean;
  sheet: Sheet | null;

  /** Parse and load a log. Returns an error message, or null on success. */
  load: (text: string, opts?: LoadOptions) => string | null;
  /** Record the stored copy's id for the loaded log (ignored if another log is loaded by now). */
  setShareId: (text: string, id: string) => void;
  /** User seek: clamps and pauses playback. */
  seek: (index: number) => void;
  stepBy: (delta: number) => void;
  turnBy: (delta: -1 | 1) => void;
  /** Timer advance: moves one step without pausing; pauses at the end (and opens the stats if the game has a winner). */
  advance: () => void;
  play: () => void;
  pause: () => void;
  togglePlay: () => void;
  setSpeed: (speed: Speed) => void;
  toggleFlip: () => void;
  openSheet: (sheet: Sheet) => void;
  closeSheet: () => void;
}

/** Board opens on the first real turn (PRD F1), or step 0 if there is none. */
export function initialCursor(replay: Replay): number {
  return replay.turnStarts.find((i) => replay.steps[i]?.state.turn.player) ?? 0;
}

const clamp = (replay: Replay | null, i: number) =>
  replay ? Math.max(0, Math.min(replay.steps.length - 1, Math.trunc(i))) : 0;

export const usePlayback = create<PlaybackState>()((set, get) => ({
  replay: null,
  source: null,
  cursor: 0,
  playing: false,
  speed: 1,
  flipped: false,
  sheet: null,

  load: (text, opts) => {
    if (!text.trim()) return "Paste a battle log first.";
    const result = parseReplay(text);
    if (isParseError(result)) return result.error;
    set({
      replay: result,
      source: {
        text,
        isSample: !!opts?.isSample,
        shareId: opts?.shareId ?? null,
        hashLink: !!opts?.hashLink,
      },
      cursor: initialCursor(result),
      playing: false,
      flipped: false,
      sheet: null,
    });
    return null;
  },
  setShareId: (text, id) =>
    set((s) =>
      s.source && s.source.text === text && s.source.shareId !== id
        ? { source: { ...s.source, shareId: id, hashLink: false } }
        : {},
    ),
  seek: (index) => set((s) => ({ cursor: clamp(s.replay, index), playing: false })),
  stepBy: (delta) => get().seek(get().cursor + delta),
  turnBy: (delta) => {
    const { replay, cursor } = get();
    if (!replay) return;
    const starts = replay.turnStarts;
    const target =
      delta < 0
        ? ([...starts].reverse().find((i) => i < cursor) ?? 0)
        : (starts.find((i) => i > cursor) ?? replay.steps.length - 1);
    get().seek(target);
  },
  advance: () =>
    set((s) => {
      if (!s.replay) return { playing: false };
      const last = s.replay.steps.length - 1;
      const cursor = Math.min(last, s.cursor + 1);
      // Playing into the end of a finished game opens the match stats (once, on arrival).
      const ended = cursor === last && s.cursor < last && !!s.replay.steps[last]?.state.winner;
      return {
        cursor,
        playing: cursor < last,
        ...(ended && !s.sheet ? { sheet: { kind: "stats" } as const } : {}),
      };
    }),
  play: () =>
    set((s) => {
      if (!s.replay) return {};
      // Pressing play at the end restarts from the beginning.
      const atEnd = s.cursor >= s.replay.steps.length - 1;
      return { playing: true, cursor: atEnd ? 0 : s.cursor };
    }),
  pause: () => set({ playing: false }),
  togglePlay: () => (get().playing ? get().pause() : get().play()),
  setSpeed: (speed) => set({ speed }),
  toggleFlip: () => set((s) => ({ flipped: !s.flipped })),
  openSheet: (sheet) => set({ sheet, playing: sheet.kind === "pile" ? get().playing : false }),
  closeSheet: () => set({ sheet: null }),
}));

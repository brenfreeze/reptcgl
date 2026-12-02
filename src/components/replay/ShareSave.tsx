"use client";
// Header actions for the loaded log. Pasted logs are stored on the server as they open
// (useOpenLog), so Share just copies /r/<id> and Save keeps that link in this browser. A log with
// no stored copy yet (the sample, or opened while offline) gets one first; if the server still
// can't be reached, Share falls back to the long #log= link and Save says it can't.
import { useEffect, useState, useSyncExternalStore } from "react";
import { createShareId } from "@/lib/share/client";
import { encodeLog, SHARE_PARAM } from "@/lib/share/link";
import { isSaved, listSaved, removeSaved, saveReplay, subscribeSaved } from "@/lib/storage/saved";
import { usePlayback } from "@/stores/playback";
import s from "./ReplayApp.module.css";

const NONE: never[] = [];

/** The loaded log's stored id, creating the stored copy if it has none yet. Null if offline. */
async function ensureShareId(): Promise<string | null> {
  const src = usePlayback.getState().source;
  if (!src) return null;
  if (src.shareId) return src.shareId;
  const id = await createShareId(src.text);
  if (id) usePlayback.getState().setShareId(src.text, id);
  return id;
}

export function SaveButton() {
  const replay = usePlayback((st) => st.replay);
  const shareId = usePlayback((st) => st.source?.shareId ?? null);
  const saved = useSyncExternalStore(subscribeSaved, listSaved, () => NONE);
  const isOn = !!shareId && saved.some((r) => r.id === shareId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!replay) return null;

  const toggle = async () => {
    setError("");
    if (isOn && shareId) {
      removeSaved(shareId);
      return;
    }
    setBusy(true);
    const id = await ensureShareId();
    setBusy(false);
    if (!id) {
      setError("Couldn't reach the server to save this replay. Try again in a moment.");
      return;
    }
    if (isSaved(id)) return;
    const winner = replay.steps.at(-1)?.state.winner ?? null;
    if (!saveReplay({ id, players: replay.players, winner })) {
      setError("This browser won't store it (private window or storage full).");
    }
  };
  return (
    <>
      <button
        type="button"
        className="btn"
        aria-pressed={isOn}
        disabled={busy}
        title={isOn ? "Saved in this browser. Click to remove it." : "Save a link to this replay"}
        onClick={() => void toggle()}
      >
        {isOn ? "Saved" : "Save"}
      </button>
      {error ? (
        <span role="alert" className={s.note}>
          {error}
        </span>
      ) : null}
    </>
  );
}

type ShareState = { forText: string } & (
  { kind: "idle" | "working" } | { kind: "copied" | "manual"; url: string; short: boolean }
);

export function ShareButton() {
  const text = usePlayback((st) => st.source?.text ?? "");
  const [saved, setState] = useState<ShareState>({ forText: "", kind: "idle" });
  // A result belongs to the log it was made for: loading another log resets it.
  const state: ShareState = saved.forText === text ? saved : { forText: text, kind: "idle" };

  useEffect(() => {
    if (saved.kind !== "copied") return;
    const t = setTimeout(() => setState({ forText: saved.forText, kind: "idle" }), 5000);
    return () => clearTimeout(t);
  }, [saved]);

  const share = async () => {
    const forText = text;
    setState({ forText, kind: "working" });
    const id = await ensureShareId();
    const short = !!id;
    const url = id
      ? `${window.location.origin}/r/${id}`
      : `${window.location.origin}/replay#${SHARE_PARAM}=${await encodeLog(forText)}`;
    try {
      await navigator.clipboard.writeText(url);
      setState({ forText, kind: "copied", url, short });
    } catch {
      // Clipboard blocked: show the link to copy by hand.
      setState({ forText, kind: "manual", url, short });
    }
  };

  return (
    <>
      <button
        type="button"
        className="btn"
        disabled={state.kind === "working"}
        onClick={() => void share()}
        title="Copy the link to this replay"
      >
        {state.kind === "working" ? "Copying…" : "Share link"}
      </button>
      <span role="status" className={s.note}>
        {state.kind === "copied"
          ? state.short
            ? "Link copied"
            : "Link copied (long: the server couldn’t be reached)"
          : ""}
      </span>
      {state.kind === "manual" ? (
        <input
          className={s.shareUrl}
          data-testid="share-url"
          aria-label="Share link"
          readOnly
          value={state.url}
          onFocus={(e) => e.currentTarget.select()}
          autoFocus
        />
      ) : null}
    </>
  );
}

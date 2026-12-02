"use client";
// Header actions for the loaded log: save it in this browser, or copy a share link (a short
// /r/<id> link stored in the database, or the long #log= link when the server can't be reached).
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { encodeLog, SHARE_PARAM } from "@/lib/share/link";
import { listSaved, logId, removeSaved, saveReplay, subscribeSaved } from "@/lib/storage/saved";
import { usePlayback } from "@/stores/playback";
import s from "./ReplayApp.module.css";

const NONE: never[] = [];

export function SaveButton() {
  const replay = usePlayback((st) => st.replay);
  const text = usePlayback((st) => st.source?.text ?? "");
  const id = useMemo(() => logId(text), [text]);
  const saved = useSyncExternalStore(subscribeSaved, listSaved, () => NONE);
  const isSaved = saved.some((r) => r.id === id);
  const [failed, setFailed] = useState(false);
  if (!replay) return null;

  const toggle = () => {
    if (isSaved) {
      removeSaved(id);
      return;
    }
    const last = replay.steps.at(-1)?.state.winner ?? null;
    setFailed(!saveReplay(text, { players: replay.players, winner: last }));
  };
  return (
    <>
      <button
        type="button"
        className="btn"
        aria-pressed={isSaved}
        title={isSaved ? "Saved in this browser. Click to remove it." : "Save in this browser"}
        onClick={toggle}
      >
        {isSaved ? "Saved" : "Save"}
      </button>
      {failed ? (
        <span role="alert" className={s.note}>
          This browser won&apos;t store it (private window or storage full).
        </span>
      ) : null}
    </>
  );
}

type ShareState = { forText: string } & (
  { kind: "idle" | "working" } | { kind: "copied" | "manual"; url: string; short: boolean }
);

/**
 * A short link (`/r/<id>`, the log stored on the server) when the share API answers; otherwise
 * the long no-server link with the whole log in the fragment (`/replay#log=…`).
 */
async function makeLink(text: string): Promise<{ url: string; short: boolean }> {
  const payload = await encodeLog(text);
  try {
    const res = await fetch("/api/share", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ payload }),
    });
    if (res.ok) {
      const { id } = (await res.json()) as { id?: unknown };
      if (typeof id === "string" && /^[0-9A-Za-z]{8}$/.test(id)) {
        return { url: `${window.location.origin}/r/${id}`, short: true };
      }
    }
  } catch {
    // offline or the API is down: fall through to the long link
  }
  return { url: `${window.location.origin}/replay#${SHARE_PARAM}=${payload}`, short: false };
}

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
    const { url, short } = await makeLink(forText);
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
        title="Copy a link to this replay. Short links store the log on reptcgl's server."
      >
        {state.kind === "working" ? "Sharing…" : "Share link"}
      </button>
      <span role="status" className={s.note}>
        {state.kind === "copied"
          ? state.short
            ? "Short link copied"
            : "Link copied (long: the server couldn\u2019t be reached)"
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

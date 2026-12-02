"use client";
// Header actions for the loaded log: save it in this browser, or copy a share link that carries
// the whole log in the URL fragment (no server, no database).
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { shareUrl } from "@/lib/share/link";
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

type ShareState = { kind: "idle" } | { kind: "copied" | "inBar"; length: number };

export function ShareButton() {
  const text = usePlayback((st) => st.source?.text ?? "");
  const [state, setState] = useState<ShareState>({ kind: "idle" });

  useEffect(() => {
    if (state.kind === "idle") return;
    const t = setTimeout(() => setState({ kind: "idle" }), 4000);
    return () => clearTimeout(t);
  }, [state]);

  const share = async () => {
    const url = await shareUrl(window.location.origin, text);
    // The address bar becomes the link too, so it can be copied by hand if the clipboard is blocked.
    history.replaceState(history.state, "", url);
    try {
      await navigator.clipboard.writeText(url);
      setState({ kind: "copied", length: url.length });
    } catch {
      setState({ kind: "inBar", length: url.length });
    }
  };

  return (
    <>
      <button
        type="button"
        className="btn"
        onClick={() => void share()}
        title="Copy a link with the whole log inside it"
      >
        Share link
      </button>
      <span role="status" className={s.note}>
        {state.kind === "copied"
          ? `Link copied (${state.length.toLocaleString()} characters)`
          : state.kind === "inBar"
            ? "Copy the link from the address bar"
            : ""}
      </span>
    </>
  );
}

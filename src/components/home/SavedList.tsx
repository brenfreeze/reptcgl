"use client";
// Replays saved in this browser (localStorage), newest first. Opening one re-parses its log.
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { listSaved, removeSaved, subscribeSaved, type SavedReplay } from "@/lib/storage/saved";
import { usePlayback } from "@/stores/playback";

const NONE: SavedReplay[] = [];
const fmt = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

export function SavedList() {
  const router = useRouter();
  const load = usePlayback((s) => s.load);
  const saved = useSyncExternalStore(subscribeSaved, listSaved, () => NONE);
  const [error, setError] = useState("");
  if (saved.length === 0) return null;

  const open = (r: SavedReplay) => {
    const err = load(r.text);
    setError(err ?? "");
    if (!err) router.push("/replay");
  };

  return (
    <section className="grid gap-3" aria-labelledby="saved-h">
      <h2 id="saved-h" className="font-display text-lg font-semibold tracking-wide uppercase">
        Saved replays
      </h2>
      <ul
        className="border-line divide-line grid divide-y rounded-lg border"
        data-testid="saved-list"
      >
        {saved.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
            <button
              type="button"
              className="min-w-0 flex-1 cursor-pointer text-left"
              onClick={() => open(r)}
            >
              <span className="font-display text-[16px] font-semibold">
                {r.players[0]} <span className="text-muted font-medium">vs</span> {r.players[1]}
              </span>
              <span className="text-muted block text-xs">
                {r.winner ? `${r.winner} won · ` : ""}
                saved {fmt.format(r.savedAt)}
              </span>
            </button>
            <button
              type="button"
              className="btn"
              aria-label={`Delete ${r.players[0]} vs ${r.players[1]}`}
              onClick={() => removeSaved(r.id)}
            >
              Delete
            </button>
          </li>
        ))}
      </ul>
      {error ? (
        <p role="alert" className="text-dmg text-sm">
          {error}
        </p>
      ) : null}
      <p className="text-muted text-xs">Saved in this browser only.</p>
    </section>
  );
}

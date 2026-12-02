"use client";
// Replay page shell: header, grid layout (log | board, transport under the board), page-level hooks.
import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";
import { collectCardHints, collectCardNames } from "@/lib/cards/collect";
import { prefetchCardImages } from "@/lib/cards/client";
import { usePlayback } from "@/stores/playback";
import { BattleLog } from "./BattleLog";
import { Board } from "./Board";
import { CardPreviewProvider } from "./CardPreview";
import {
  type SharedInit,
  useGlobalPaste,
  useOpenLog,
  useReplayAddress,
  usePlaybackTimer,
  useReplayKeyboard,
  useShareLink,
} from "./hooks";
import { FeedbackButton } from "@/components/feedback/FeedbackButton";
import { SaveButton, ShareButton } from "./ShareSave";
import { ParserReport } from "./ParserReport";
import { PasteDialog } from "./PasteDialog";
import { PileSheet } from "./PileSheet";
import { ReadSheet } from "./ReadSheet";
import { StatsSheet } from "./StatsSheet";
import { PlayerName } from "./PlayerText";
import s from "./ReplayApp.module.css";
import { Transport } from "./Transport";

const LOG_KEY = "replay:log-collapsed";
const logListeners = new Set<() => void>();
let logMemo: boolean | null = null; // survives storage being blocked (private mode)
function readLog(): boolean {
  if (logMemo !== null) return logMemo;
  try {
    return localStorage.getItem(LOG_KEY) === "1";
  } catch {
    return false;
  }
}
function writeLog(v: boolean) {
  logMemo = v;
  try {
    localStorage.setItem(LOG_KEY, v ? "1" : "0");
  } catch {}
  logListeners.forEach((f) => f());
}
function subscribeLog(f: () => void) {
  logListeners.add(f);
  return () => logListeners.delete(f);
}

/** `shared`: the log of a short link (`/r/<id>`), fetched on the server. */
export function ReplayApp({ shared }: { shared?: SharedInit } = {}) {
  const replay = usePlayback((st) => st.replay);
  const isSample = usePlayback((st) => !!st.source?.isSample);
  const sheetOpen = usePlayback((st) => st.sheet !== null);
  const openSheet = usePlayback((st) => st.openSheet);
  const toggleFlip = usePlayback((st) => st.toggleFlip);

  // Collapsed battle log: a per-viewer preference, remembered in this browser only.
  const logCollapsed = useSyncExternalStore(subscribeLog, readLog, () => false);

  usePlaybackTimer();
  useReplayKeyboard();
  const openLog = useOpenLog();
  useGlobalPaste(openLog);
  useReplayAddress();
  // Opens a #log= share link; with nothing loaded and no link, the paste dialog.
  useShareLink(shared);

  useEffect(() => {
    if (!replay) return;
    // Logs exported with IDs on name the exact printing; the first one seen stands for the name.
    const ids = Object.fromEntries(
      Object.entries(replay.cardIds).flatMap(([n, xs]) => (xs[0] ? [[n, xs[0]]] : [])),
    );
    prefetchCardImages(collectCardNames(replay), collectCardHints(replay), ids);
  }, [replay]);

  const unknown = replay?.diagnostics.unknownLines.length ?? 0;

  return (
    <CardPreviewProvider>
      <div className={`${s.app} ${logCollapsed ? s.logCollapsed : ""}`}>
        <header className={s.top}>
          <Link href="/" className={s.brand}>
            reptcgl
          </Link>
          {replay && (
            <div className={s.match}>
              <PlayerName replay={replay} player={replay.players[0]} />
              <span className={s.vs}>vs</span>
              <PlayerName replay={replay} player={replay.players[1]} />
            </div>
          )}
          {isSample && <span className={s.sampleTag}>Sample battle</span>}
          <span className={s.spacer} />
          {unknown > 0 && (
            <button type="button" className="btn" onClick={() => openSheet({ kind: "report" })}>
              Parser report <span className={s.badge}>{unknown}</span>
            </button>
          )}
          {replay && (
            <button type="button" className="btn" onClick={toggleFlip}>
              Flip board
            </button>
          )}
          {replay && <SaveButton />}
          {replay && <ShareButton />}
          <FeedbackButton />
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => openSheet({ kind: "paste" })}
          >
            Paste a log
          </button>
        </header>

        {replay ? (
          <>
            <main className={s.board} aria-hidden={sheetOpen || undefined}>
              <Board />
            </main>
            {/* Transport before the log in source order: Tab reaches Play and the timeline
                without walking every log row. The grid areas keep the visual layout. */}
            <div className={s.transport}>
              <Transport />
            </div>
            <div className={s.log}>
              <BattleLog collapsed={logCollapsed} onToggle={() => writeLog(!logCollapsed)} />
            </div>
          </>
        ) : (
          <main className={s.empty}>
            <p>Paste a TCG Live battle log to start the replay.</p>
          </main>
        )}

        <PasteDialog />
        <PileSheet />
        <ReadSheet />
        <StatsSheet />
        <ParserReport />
      </div>
    </CardPreviewProvider>
  );
}

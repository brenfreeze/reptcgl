"use client";

import { useState } from "react";
import { SAMPLE_LOG } from "@/lib/samples";
import { usePlayback } from "@/stores/playback";
import { useOpenLog } from "./hooks";
import { Sheet } from "./Sheet";
import styles from "./Sheet.module.css";

function PasteForm({ initialText, initialError }: { initialText: string; initialError: string }) {
  const open = useOpenLog();
  const closeSheet = usePlayback((s) => s.closeSheet);
  const [text, setText] = useState(initialText);
  const [error, setError] = useState(initialError);

  return (
    <Sheet
      title="Paste a battle log"
      subtitle="After a match in TCG Live, open the Battle Log, copy it, and paste the whole thing here, starting from Setup. You can also paste anywhere on this page. The replay is stored on reptcgl’s server so it gets its own link."
      onClose={closeSheet}
      footer={
        <>
          {error ? (
            <p role="alert" className={styles.err}>
              {error}
            </p>
          ) : null}
          <span className="spacer" />
          <button
            type="button"
            className="btn"
            onClick={() => setError(open(SAMPLE_LOG, { isSample: true }) ?? "")}
          >
            Load sample
          </button>
          <button type="button" className="btn" onClick={closeSheet}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setError(open(text) ?? "")}
          >
            Replay log
          </button>
        </>
      }
    >
      <textarea
        className={styles.textarea}
        aria-label="Battle log text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        spellCheck={false}
        autoFocus
        placeholder={"Setup\nPlayerOne chose heads for the opening coin flip.\n…"}
      />
    </Sheet>
  );
}

export function PasteDialog() {
  const sheet = usePlayback((s) => s.sheet);
  if (sheet?.kind !== "paste") return null;
  return <PasteForm initialText={sheet.text ?? ""} initialError={sheet.error ?? ""} />;
}

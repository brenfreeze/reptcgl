"use client";

import { useEffect, useRef, useState } from "react";
import pkg from "../../../package.json";
import { usePlayback } from "@/stores/playback";
import { Sheet } from "./Sheet";
import styles from "./Sheet.module.css";

export function ParserReport() {
  const sheet = usePlayback((s) => s.sheet);
  const replay = usePlayback((s) => s.replay);
  const closeSheet = usePlayback((s) => s.closeSheet);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  if (sheet?.kind !== "report" || !replay) return null;

  const lines = replay.diagnostics.unknownLines;
  const copy = async () => {
    const report = `reptcgl v${pkg.version}\n${lines.map((l) => `${l.lineNo}: ${l.text}`).join("\n")}`;
    try {
      await navigator.clipboard.writeText(report);
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Sheet
      title="Parser report"
      subtitle="These lines weren't understood, so the board ignores them. Copy the report if you want to share it."
      onClose={closeSheet}
      footer={
        <>
          <span className="spacer" />
          <span role="status" className={styles.muted} style={{ fontSize: 13 }}>
            {copied ? "Copied" : ""}
          </span>
          <button type="button" className="btn" onClick={copy}>
            Copy report
          </button>
          <button type="button" className="btn" onClick={closeSheet}>
            Close
          </button>
        </>
      }
    >
      <ul className={styles.lines}>
        {lines.map((l) => (
          <li key={l.lineNo}>
            <span>{l.lineNo}:</span>
            {l.text}
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

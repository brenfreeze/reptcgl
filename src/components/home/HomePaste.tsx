"use client";

import { useState } from "react";
import { SAMPLE_LOG } from "@/lib/samples";
import { useOpenLog } from "@/components/replay/hooks";

const STEPS = [
  <>
    In TCG Live <b className="font-semibold">Settings</b>, make sure{" "}
    <b className="font-semibold">Hide IDs</b> is turned off, so the log names the exact card
    printings.
  </>,
  <>
    After a match, click <b className="font-semibold">Export</b> on the Battle Log to copy it.
  </>,
  <>Paste it here.</>,
];

export function HomePaste() {
  const open = useOpenLog();
  const [text, setText] = useState("");
  const [error, setError] = useState("");

  const run = (log: string, isSample: boolean) => {
    // Shows the replay at once; it's stored and its address becomes /r/<id> a moment later.
    setError(open(log, { isSample }) ?? "");
  };

  return (
    <section className="grid gap-3" aria-labelledby="paste-h">
      <h2 id="paste-h" className="font-display text-lg font-semibold tracking-wide uppercase">
        Replay a match
      </h2>
      <ol className="grid gap-2 text-sm" aria-label="How to get a battle log">
        {STEPS.map((step, i) => (
          <li key={i} className="flex items-baseline gap-2.5">
            <span
              aria-hidden="true"
              className="bg-fg text-bg font-display grid size-5 flex-none place-items-center rounded-full text-[12px] leading-none font-bold"
            >
              {i + 1}
            </span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
      <textarea
        aria-label="Battle log text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        spellCheck={false}
        placeholder={"Setup\nPlayerOne chose heads for the opening coin flip.\n…"}
        className="bg-panel border-line text-fg box-border min-h-60 w-full resize-y rounded-lg border p-2.5 font-mono text-[12.5px] leading-snug"
      />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-primary" onClick={() => run(text, false)}>
          Replay log
        </button>
        <button type="button" className="btn" onClick={() => run(SAMPLE_LOG, true)}>
          Load sample
        </button>
      </div>
      <p className="text-muted text-xs">
        Each replay is stored on reptcgl&apos;s server so it gets its own link you can share.
      </p>
      {error ? (
        <p role="alert" className="text-dmg text-sm">
          {error}
        </p>
      ) : null}
    </section>
  );
}

"use client";
// "Feedback" button and its form (home page and replay header). The message goes to
// POST /api/feedback, which stores it and emails it to the app's owner.
import { useId, useState } from "react";
import { type FeedbackResult, sendFeedback } from "@/lib/feedback/client";
import { Sheet } from "@/components/replay/Sheet";
import s from "./Feedback.module.css";

const MAX = 4000;

const ERRORS: Record<Exclude<FeedbackResult, "sent">, string> = {
  limited: "You've sent a few messages already. Try again in a few minutes.",
  unavailable: "Feedback isn't available right now. Try again later.",
  error: "Couldn't send it. Check your connection and try again.",
};

export function FeedbackButton({ className = "btn" }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        Feedback
      </button>
      {open ? <FeedbackSheet onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function FeedbackSheet({ onClose }: { onClose: () => void }) {
  const formId = useId();
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim() || state === "sending") return;
    setError("");
    setState("sending");
    // The path only: a #log= link's fragment is the whole log.
    const result = await sendFeedback({ message, email, website, page: location.pathname });
    if (result === "sent") {
      setState("sent");
    } else {
      setState("idle");
      setError(ERRORS[result]);
    }
  };

  if (state === "sent") {
    return (
      <Sheet
        title="Feedback"
        size="small"
        onClose={onClose}
        footer={
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Close
          </button>
        }
      >
        <p role="status" className={s.thanks}>
          Thanks! Your feedback was sent.
        </p>
      </Sheet>
    );
  }

  return (
    <Sheet
      title="Feedback"
      subtitle="Found a bug, a log that replays wrong, or have an idea? Tell me."
      size="small"
      onClose={onClose}
      footer={
        <>
          {error ? (
            <p role="alert" className="text-dmg m-0 basis-full text-[13px]">
              {error}
            </p>
          ) : null}
          <span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            form={formId}
            className="btn btn-primary"
            disabled={!message.trim() || state === "sending"}
          >
            {state === "sending" ? "Sending…" : "Send"}
          </button>
        </>
      }
    >
      <form id={formId} className={s.form} onSubmit={(e) => void submit(e)}>
        <label className={s.field}>
          Message
          <textarea
            className={`${s.input} ${s.message}`}
            value={message}
            maxLength={MAX}
            required
            onChange={(e) => setMessage(e.target.value)}
          />
          {message.length > MAX - 500 ? (
            <span className={s.count}>
              {message.length} / {MAX}
            </span>
          ) : null}
        </label>
        <label className={s.field}>
          <span>
            Your email <span className={s.hint}>(optional, if you&apos;d like a reply)</span>
          </span>
          <input
            className={s.input}
            type="email"
            autoComplete="email"
            maxLength={200}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <div className={s.trap} aria-hidden="true">
          <label>
            Website
            <input
              tabIndex={-1}
              autoComplete="off"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
            />
          </label>
        </div>
        <p className={s.note}>The address of this page is sent along with your message.</p>
      </form>
    </Sheet>
  );
}

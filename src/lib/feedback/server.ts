// Feedback from the app's Feedback form (server only). Each message is stored in Neon (table
// `feedback`, db/migrations/002_feedback.sql) and emailed through Resend's REST API.
//
// Without a domain of their own, Resend accounts send from onboarding@resend.dev and only to the
// account's own address, which is exactly this case: FEEDBACK_TO is the owner's inbox. Set
// FEEDBACK_FROM once a domain is verified.
import { db } from "@/lib/db";

export const MAX_MESSAGE = 4000;

export interface Feedback {
  message: string;
  email: string | null;
  page: string | null;
  userAgent: string | null;
}

const DEFAULT_FROM = "reptcgl <onboarding@resend.dev>";
const RESEND_URL = "https://api.resend.com/emails";

export const canEmail = () => !!process.env.RESEND_API_KEY && !!process.env.FEEDBACK_TO;
export const canStore = () => !!process.env.DATABASE_URL;

/** The email's subject: the first line of the message, cut to fit. */
export function subjectFor(message: string): string {
  const first = message.trim().split("\n")[0]?.trim() ?? "";
  const cut = first.length > 60 ? `${first.slice(0, 59)}…` : first;
  return `reptcgl feedback: ${cut}`;
}

export function bodyFor(f: Feedback): string {
  return [
    f.message.trim(),
    "",
    "—",
    `Reply to: ${f.email ?? "(not given)"}`,
    `Page: ${f.page ?? "(unknown)"}`,
    `Browser: ${f.userAgent ?? "(unknown)"}`,
  ].join("\n");
}

/** Email it to FEEDBACK_TO. False when email isn't configured or Resend refused it. */
export async function emailFeedback(f: Feedback): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  const to = process.env.FEEDBACK_TO;
  if (!key || !to) return false;
  try {
    const res = await fetch(RESEND_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.FEEDBACK_FROM || DEFAULT_FROM,
        to: [to],
        subject: subjectFor(f.message),
        text: bodyFor(f),
        ...(f.email ? { reply_to: f.email } : {}),
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      // Resend's error body names the problem (bad key, unverified sender); never the key itself.
      console.error("feedback: email failed", res.status, await res.text().catch(() => ""));
      return false;
    }
    return true;
  } catch (e) {
    console.error("feedback: email failed", e);
    return false;
  }
}

/** Store it. False when there's no database or the insert failed. */
export async function storeFeedback(f: Feedback, emailed: boolean): Promise<boolean> {
  const sql = db();
  if (!sql) return false;
  try {
    await sql.query(
      "INSERT INTO feedback (message, email, page, user_agent, emailed) VALUES ($1, $2, $3, $4, $5)",
      [f.message, f.email, f.page, f.userAgent, emailed],
    );
    return true;
  } catch (e) {
    console.error("feedback: insert failed", e);
    return false;
  }
}

/**
 * A few messages per address in a window, per server instance. Best effort (instances don't
 * share it), but enough to stop one tab from flooding the inbox. Addresses are never stored.
 */
const WINDOW_MS = 10 * 60_000;
const PER_WINDOW = 5;
const recent = new Map<string, number[]>();

export function allowFeedback(ip: string, now = Date.now()): boolean {
  if (recent.size > 5000) recent.clear();
  const times = (recent.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (times.length >= PER_WINDOW) {
    recent.set(ip, times);
    return false;
  }
  recent.set(ip, [...times, now]);
  return true;
}

export const resetFeedbackLimit = () => recent.clear();

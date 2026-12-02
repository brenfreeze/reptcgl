// Sends the Feedback form to POST /api/feedback.

export type FeedbackResult = "sent" | "limited" | "unavailable" | "error";

export async function sendFeedback(body: {
  message: string;
  email: string;
  page: string;
  website: string;
}): Promise<FeedbackResult> {
  try {
    const res = await fetch("/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) return "sent";
    if (res.status === 429) return "limited";
    if (res.status === 503) return "unavailable";
    return "error";
  } catch {
    return "error";
  }
}

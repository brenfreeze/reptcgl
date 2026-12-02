import { metric } from "@vercel/functions";
import { z } from "zod";
import {
  allowFeedback,
  canEmail,
  canStore,
  emailFeedback,
  type Feedback,
  MAX_MESSAGE,
  storeFeedback,
} from "@/lib/feedback/server";

const Body = z.object({
  message: z.string().trim().min(1).max(MAX_MESSAGE),
  email: z.union([z.literal(""), z.email().max(200)]).optional(),
  page: z.string().max(300).optional(),
  // Honeypot: a field people never see. Bots that fill every input get a quiet "ok".
  website: z.string().max(500).optional(),
});

/**
 * Send feedback. Body: { message, email?, page?, website? }.
 * 200 { ok } · 400 bad body · 429 too many · 503 nowhere to send it · 502 every destination failed.
 */
export async function POST(request: Request): Promise<Response> {
  const done = (outcome: string, res: Response) => {
    metric("feedback.received", 1, { outcome });
    return res;
  };

  if (!canEmail() && !canStore()) {
    return done(
      "unavailable",
      Response.json({ error: "Feedback is unavailable" }, { status: 503 }),
    );
  }
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return done("invalid", Response.json({ error: "Invalid JSON body" }, { status: 400 }));
  }
  const body = Body.safeParse(json);
  if (!body.success) {
    return done("invalid", Response.json({ error: "Expected { message }" }, { status: 400 }));
  }
  if (body.data.website) return done("spam", Response.json({ ok: true }));

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!allowFeedback(ip)) {
    return done("limited", Response.json({ error: "Too many messages" }, { status: 429 }));
  }

  const f: Feedback = {
    message: body.data.message,
    email: body.data.email || null,
    page: body.data.page || null,
    userAgent: request.headers.get("user-agent")?.slice(0, 300) ?? null,
  };
  const emailed = await emailFeedback(f);
  const stored = await storeFeedback(f, emailed);
  metric("feedback.delivery", 1, { emailed: String(emailed), stored: String(stored) });
  if (!emailed && !stored) {
    return done("error", Response.json({ error: "Could not send feedback" }, { status: 502 }));
  }
  return done("success", Response.json({ ok: true }));
}

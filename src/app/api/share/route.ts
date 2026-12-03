import { metric, waitUntil } from "@vercel/functions";
import { z } from "zod";
import { isParseError, parseReplay } from "@/lib/replay";
import { decodeLog } from "@/lib/share/link";
import { createShare, hasShareStore } from "@/lib/share/store";

// A real game's payload is ~2.5 KB; this leaves room for long games and refuses junk early.
const MAX_PAYLOAD = 120_000;
const Body = z.object({ payload: z.string().min(4).max(MAX_PAYLOAD) });

/**
 * Create a short share link. Body: { payload } (the compressed log, as in #log= links).
 * 201 { id } · 400 not a battle log · 503 no database (the client falls back to a #log= link).
 */
export async function POST(request: Request): Promise<Response> {
  const startedAt = performance.now();
  const done = (outcome: string, res: Response) => {
    metric("share.created", 1, { outcome });
    metric("share.duration_ms", performance.now() - startedAt, { outcome });
    return res;
  };

  if (!hasShareStore()) {
    return done("unavailable", Response.json({ error: "Sharing is unavailable" }, { status: 503 }));
  }
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return done("invalid", Response.json({ error: "Invalid JSON body" }, { status: 400 }));
  }
  const body = Body.safeParse(json);
  const text = body.success ? await decodeLog(body.data.payload) : null;
  if (text === null) {
    return done("invalid", Response.json({ error: "Expected { payload }" }, { status: 400 }));
  }
  // Only store things that parse as a battle log (two players found).
  const replay = parseReplay(text);
  if (isParseError(replay)) {
    return done("invalid", Response.json({ error: replay.error }, { status: 400 }));
  }
  try {
    const id = await createShare(text, replay.players);
    // Draw its link preview now, in the background, so the first share's preview is instant.
    waitUntil(
      fetch(new URL(`/r/${id}/og.jpg`, request.url))
        .then((r) => r.arrayBuffer())
        .catch(() => undefined),
    );
    return done("success", Response.json({ id }, { status: 201 }));
  } catch (e) {
    console.error("share: insert failed", e);
    return done("error", Response.json({ error: "Could not save the link" }, { status: 500 }));
  }
}

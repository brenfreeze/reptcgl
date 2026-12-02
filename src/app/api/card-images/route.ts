import { metric } from "@vercel/functions";
import { z } from "zod";
import { lookupCardImage, LOOKUP_FAILED } from "@/lib/cards/tcgdex";
import type { CardImageMap } from "@/lib/cards/types";
import { UNKNOWN_CARD } from "@/lib/replay/types";

// Each name can take several TCGdex requests; more in parallel made TCGdex answer 503.
const CONCURRENCY = 4;

const Body = z.object({
  names: z.array(z.string().min(1).max(100)).min(1).max(300),
  /** Card name → attack/Ability names used in the log, to pick the right printing. */
  hints: z.record(z.string().max(100), z.array(z.string().min(1).max(100)).max(12)).optional(),
  /** Card name → TCG Live card id ("sv9_56") from the log, to pick the exact printing. */
  ids: z
    .record(
      z.string().max(100),
      z
        .string()
        .max(40)
        .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*(?:_[a-z0-9]+)+$/i),
    )
    .optional(),
});

export async function POST(request: Request): Promise<Response> {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = Body.safeParse(json);
  if (!parsed.success) {
    return Response.json(
      {
        error:
          "Expected { names: string[], hints?: Record<string, string[]>, ids?: Record<string, string> } (1-300 names)",
      },
      { status: 400 },
    );
  }
  const names = [...new Set(parsed.data.names)].filter((n) => n !== UNKNOWN_CARD);

  const startedAt = performance.now();
  const out: CardImageMap = {};
  let next = 0;
  let failed = 0;
  const worker = async () => {
    while (next < names.length) {
      const name = names[next++]!;
      const r = await lookupCardImage(
        name,
        parsed.data.hints?.[name] ?? [],
        parsed.data.ids?.[name],
      );
      // A name TCGdex didn't answer for is left out: the client asks again later instead of
      // remembering "no image" for the whole visit.
      if (r === LOOKUP_FAILED) failed++;
      else out[name] = r;
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, names.length) }, worker));
  if (failed) console.warn(`card-images: ${failed}/${names.length} lookups failed (TCGdex)`);
  metric("card_images.request", 1, {
    outcome: failed ? (failed === names.length ? "failed" : "partial") : "ok",
  });
  metric("card_images.failed_lookups", failed);
  metric("card_images.duration_ms", performance.now() - startedAt);
  return Response.json(out);
}

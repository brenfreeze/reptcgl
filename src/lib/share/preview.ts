// Link-preview images as cached bytes (server only). Vercel Functions run in one region (fra1), so
// this cache is shared by every request: an image is drawn once, not once per CDN location.
import { cacheLife } from "next/cache";
import { matchImage, siteImage } from "./og-image";
import { shareSummary } from "./summary";

/** A stored replay's preview (JPEG), or null when there is no such replay. */
export async function replayPreview(id: string): Promise<Uint8Array | null> {
  "use cache";
  const summary = await shareSummary(id);
  if (!summary) {
    cacheLife("minutes");
    return null;
  }
  const { jpeg, complete } = await matchImage(summary);
  // A log never changes, but a card's art can be missing (not imaged yet) or fail to load: then
  // draw it again within the hour.
  if (complete) cacheLife("weeks");
  else cacheLife("hours");
  return jpeg;
}

/** The site's preview (JPEG). */
export async function sitePreview(): Promise<Uint8Array> {
  "use cache";
  cacheLife("weeks");
  return siteImage();
}

/** CDN headers: browsers revalidate hourly, Vercel's CDN keeps it for a day (stale for a week). */
export function previewResponse(jpeg: Uint8Array): Response {
  return new Response(jpeg as BodyInit, {
    headers: {
      "content-type": "image/jpeg",
      "content-length": String(jpeg.byteLength),
      "cache-control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
    },
  });
}

export const PREVIEW_SIZE = { width: 1200, height: 630 };

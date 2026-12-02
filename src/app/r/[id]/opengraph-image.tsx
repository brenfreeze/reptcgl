import { matchImage, OG_SIZE, siteImage } from "@/lib/share/og-image";
import { shareSummary } from "@/lib/share/summary";

export const alt = "Both players' best performing cards, face to face";
export const size = OG_SIZE;
export const contentType = "image/png";

/** The link preview for /r/<id>: each player's best performing card with "VS" between. */
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const summary = await shareSummary(id);
  return summary ? matchImage(summary) : siteImage();
}

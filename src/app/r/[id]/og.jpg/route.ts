import { previewResponse, replayPreview, sitePreview } from "@/lib/share/preview";

/** /r/<id>/og.jpg: the replay's link preview (both best cards, "VS"); the site's if it's unknown. */
export async function GET(_req: Request, { params }: RouteContext<"/r/[id]/og.jpg">) {
  const { id } = await params;
  return previewResponse((await replayPreview(id)) ?? (await sitePreview()));
}

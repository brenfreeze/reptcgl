import { previewResponse, sitePreview } from "@/lib/share/preview";

/** /og.jpg: the site's link preview. */
export async function GET() {
  return previewResponse(await sitePreview());
}

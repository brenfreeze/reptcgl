import { OG_SIZE, siteImage } from "@/lib/share/og-image";

export const alt = "reptcgl: replay your Pokémon TCG Live matches";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return siteImage();
}

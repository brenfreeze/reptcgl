import type { Metadata } from "next";
import { Instrument_Sans, JetBrains_Mono, Saira_Condensed } from "next/font/google";
import "./globals.css";

const saira = Saira_Condensed({
  variable: "--font-saira",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});

const instrument = Instrument_Sans({
  variable: "--font-instrument",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const jetbrains = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

// Absolute URLs for link previews: the production domain on Vercel, localhost otherwise.
const site = process.env.VERCEL_PROJECT_PRODUCTION_URL
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  : "http://localhost:3000";

const SITE_IMAGE = {
  url: "/og.jpg",
  width: 1200,
  height: 630,
  type: "image/jpeg",
  alt: "reptcgl: replay your Pokémon TCG Live matches",
};

const description = "Paste a Pokémon TCG Live battle log and replay the match step by step.";

export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: "reptcgl",
  description,
  openGraph: {
    title: "reptcgl",
    description,
    siteName: "reptcgl",
    type: "website",
    url: "/",
    images: [SITE_IMAGE],
  },
  twitter: { card: "summary_large_image", title: "reptcgl", description, images: [SITE_IMAGE] },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: browser extensions (e.g. LastPass) and the theme toggle set
    // attributes on <html> before hydration. This only silences <html>'s own attributes.
    <html
      suppressHydrationWarning
      lang="en"
      className={`${saira.variable} ${instrument.variable} ${jetbrains.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}

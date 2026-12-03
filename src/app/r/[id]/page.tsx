import type { Metadata } from "next";
import { Suspense } from "react";
import { ReplayApp } from "@/components/replay/ReplayApp";
import { sharedLog, shareSummary } from "@/lib/share/summary";

/** Title, description and link preview for a stored replay (the image is og.jpg/route.ts). */
export async function generateMetadata({ params }: PageProps<"/r/[id]">): Promise<Metadata> {
  const { id } = await params;
  const s = await shareSummary(id);
  if (!s) return { title: "Replay not found · reptcgl", robots: { index: false } };
  const [p1, p2] = s.players;
  const title = `${p1} vs ${p2}`;
  const result = s.winner ? `${s.winner} wins in ${s.turns} turns.` : `${s.turns} turns.`;
  const best = s.best.flatMap((b) => (b ? [`${b.pokemon} (${b.player})`] : [])).join(" and ");
  const description = `${result}${best ? ` Best cards: ${best}.` : ""} Replay the Pokémon TCG Live match step by step.`;
  // A JPEG route with CDN caching (og.jpg/route.ts), not opengraph-image: Messenger needs it small
  // and fast.
  const image = {
    url: `/r/${id}/og.jpg`,
    width: 1200,
    height: 630,
    type: "image/jpeg",
    alt: `${title}: each player's best performing card`,
  };
  return {
    title: `${title} · reptcgl`,
    description,
    alternates: { canonical: `/r/${id}` },
    openGraph: {
      title,
      description,
      url: `/r/${id}`,
      type: "website",
      siteName: "reptcgl",
      images: [image],
    },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

async function Shared({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const text = await sharedLog(id);
  return <ReplayApp shared={text === null ? { id, missing: true } : { id, text }} />;
}

export default function SharedReplayPage({ params }: PageProps<"/r/[id]">) {
  return (
    <Suspense
      fallback={<p className="text-muted grid min-h-dvh place-items-center">Loading replay…</p>}
    >
      <Shared params={params} />
    </Suspense>
  );
}

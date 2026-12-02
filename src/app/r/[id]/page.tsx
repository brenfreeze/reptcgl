import type { Metadata } from "next";
import { cacheLife } from "next/cache";
import { Suspense } from "react";
import { ReplayApp } from "@/components/replay/ReplayApp";
import { readShare } from "@/lib/share/store";

export const metadata: Metadata = { title: "Shared replay · reptcgl" };

/** A stored log never changes, so a found one is cached for good; a miss only briefly. */
async function sharedLog(id: string): Promise<string | null> {
  "use cache";
  const text = await readShare(id); // throws on a database error: never cached
  if (text === null) cacheLife("minutes");
  else cacheLife("max");
  return text;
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

import type { Metadata } from "next";
import { ReplayApp } from "@/components/replay/ReplayApp";

export const metadata: Metadata = { title: "Replay · reptcgl" };

export default function ReplayPage() {
  return <ReplayApp />;
}

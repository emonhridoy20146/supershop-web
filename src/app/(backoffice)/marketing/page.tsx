import type { Metadata } from "next";
import { MarketingIndex } from "@/features/marketing/nav";

export const metadata: Metadata = { title: "Marketing" };

export default function Page() {
  return <MarketingIndex />;
}

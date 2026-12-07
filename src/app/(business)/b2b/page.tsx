import type { Metadata } from "next";
import { QuickOrder } from "@/features/business-portal/quick-order";

export const metadata: Metadata = { title: "Quick order" };

export default function Page() {
  return <QuickOrder />;
}

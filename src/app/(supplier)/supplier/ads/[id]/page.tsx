import type { Metadata } from "next";
import { PortalAdBooking } from "@/features/supplier-portal/ads";

export const metadata: Metadata = { title: "Ad" };

export default async function Page({ params }: PageProps<"/supplier/ads/[id]">) {
  const { id } = await params;
  return <PortalAdBooking id={id} />;
}

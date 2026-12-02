import type { Metadata } from "next";
import { PortalProducts } from "@/features/supplier-portal/pages";

export const metadata: Metadata = { title: "Your products" };

export default function Page() {
  return <PortalProducts />;
}

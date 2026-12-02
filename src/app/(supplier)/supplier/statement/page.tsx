import type { Metadata } from "next";
import { PortalStatement } from "@/features/supplier-portal/pages";

export const metadata: Metadata = { title: "Statement" };

export default function Page() {
  return <PortalStatement />;
}

import type { Metadata } from "next";
import { PortalStatement } from "@/features/business-portal/accounts";

export const metadata: Metadata = { title: "Statement" };

export default function Page() {
  return <PortalStatement />;
}

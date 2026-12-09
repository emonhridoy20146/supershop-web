import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { LegalHoldPage } from "@/features/legal-holds/legal-holds";

export const metadata: Metadata = { title: "Legal hold" };

export default async function Page({ params }: PageProps<"/compliance/legal-holds/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["legal_hold.view"]}>
      <LegalHoldPage id={id} />
    </RequirePermission>
  );
}

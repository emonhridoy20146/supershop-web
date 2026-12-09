import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { LicencePage } from "@/features/compliance/licence-page";

export const metadata: Metadata = { title: "Licence" };

export default async function Page({ params }: PageProps<"/compliance/licences/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["compliance.view"]}>
      <LicencePage id={id} />
    </RequirePermission>
  );
}

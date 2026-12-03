import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { InspectionPage } from "@/features/compliance/work";

export const metadata: Metadata = { title: "Inspection" };

export default async function Page({ params }: PageProps<"/compliance/inspections/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["compliance.view"]}>
      <InspectionPage id={id} />
    </RequirePermission>
  );
}

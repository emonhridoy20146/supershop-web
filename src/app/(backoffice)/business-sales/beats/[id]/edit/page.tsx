import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { BeatEdit } from "@/features/business-sales/beats";

export const metadata: Metadata = { title: "Edit beat" };

export default async function Page({ params }: PageProps<"/business-sales/beats/[id]/edit">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["beat.manage"]}>
      <BeatEdit id={id} />
    </RequirePermission>
  );
}

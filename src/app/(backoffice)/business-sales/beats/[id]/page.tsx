import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { BeatPage } from "@/features/business-sales/beats";

export const metadata: Metadata = { title: "Beat" };

export default async function Page({ params }: PageProps<"/business-sales/beats/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["beat.manage"]}>
      <BeatPage id={id} />
    </RequirePermission>
  );
}

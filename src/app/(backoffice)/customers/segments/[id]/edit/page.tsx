import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SegmentEditor } from "@/features/segments/segments";

export const metadata: Metadata = { title: "Edit segment" };

export default async function Page({ params }: PageProps<"/customers/segments/[id]/edit">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["segment.manage"]}>
      <SegmentEditor id={id} />
    </RequirePermission>
  );
}

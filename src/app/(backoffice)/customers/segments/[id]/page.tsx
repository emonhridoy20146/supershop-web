import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SegmentPage } from "@/features/segments/segments";

export const metadata: Metadata = { title: "Segment" };

export default async function Page({ params }: PageProps<"/customers/segments/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["segment.view"]}>
      <SegmentPage id={id} />
    </RequirePermission>
  );
}

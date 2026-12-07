import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SegmentsList } from "@/features/segments/segments";

export const metadata: Metadata = { title: "Segments" };

export default function Page() {
  return (
    <RequirePermission anyOf={["segment.view"]}>
      <SegmentsList />
    </RequirePermission>
  );
}

import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SegmentEditor } from "@/features/segments/segments";

export const metadata: Metadata = { title: "New segment" };

export default function Page() {
  return (
    <RequirePermission anyOf={["segment.manage"]}>
      <SegmentEditor />
    </RequirePermission>
  );
}

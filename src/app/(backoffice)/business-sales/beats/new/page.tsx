import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { BeatNew } from "@/features/business-sales/beats";

export const metadata: Metadata = { title: "New beat" };

export default function Page() {
  return (
    <RequirePermission anyOf={["beat.manage"]}>
      <BeatNew />
    </RequirePermission>
  );
}

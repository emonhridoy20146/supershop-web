import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { BeatsList } from "@/features/business-sales/beats";

export const metadata: Metadata = { title: "Beats" };

export default function Page() {
  return (
    <RequirePermission anyOf={["beat.manage"]}>
      <BeatsList />
    </RequirePermission>
  );
}

import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ChallanNew } from "@/features/business-sales/challans";

export const metadata: Metadata = { title: "New challan" };

export default function Page() {
  return (
    <RequirePermission anyOf={["challan.create"]}>
      <ChallanNew />
    </RequirePermission>
  );
}

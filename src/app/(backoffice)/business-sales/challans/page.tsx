import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ChallansList } from "@/features/business-sales/challans";

export const metadata: Metadata = { title: "Challans" };

export default function Page() {
  return (
    <RequirePermission anyOf={["business_customer.view"]}>
      <ChallansList />
    </RequirePermission>
  );
}

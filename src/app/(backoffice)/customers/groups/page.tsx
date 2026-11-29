import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CustomerGroupsList } from "@/features/customers/customer-groups";

export const metadata: Metadata = { title: "Customer groups" };

export default function Page() {
  return (
    <RequirePermission anyOf={["customer.view"]}>
      <CustomerGroupsList />
    </RequirePermission>
  );
}

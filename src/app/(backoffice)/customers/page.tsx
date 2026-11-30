import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CustomersList } from "@/features/customers/customers-list";

export const metadata: Metadata = { title: "Customers" };

export default function Page() {
  return (
    <RequirePermission anyOf={["customer.view_details"]}>
      <CustomersList />
    </RequirePermission>
  );
}

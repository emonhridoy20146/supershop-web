import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CustomerNew } from "@/features/customers/customer-form";

export const metadata: Metadata = { title: "Add customer" };

export default function Page() {
  return (
    <RequirePermission anyOf={["customer.create"]}>
      <CustomerNew />
    </RequirePermission>
  );
}

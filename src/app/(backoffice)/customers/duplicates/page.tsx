import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CustomerDuplicates } from "@/features/customers/duplicates";

export const metadata: Metadata = { title: "Possible duplicates" };

export default function Page() {
  return (
    <RequirePermission anyOf={["customer.merge"]}>
      <CustomerDuplicates />
    </RequirePermission>
  );
}

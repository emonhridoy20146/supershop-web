import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { Mushak610 } from "@/features/vat/compliance";

export const metadata: Metadata = { title: "Invoices above the limit (6.10)" };

export default function Page() {
  return (
    <RequirePermission anyOf={["vat.view"]}>
      <Mushak610 />
    </RequirePermission>
  );
}

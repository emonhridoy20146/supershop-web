import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { Register621 } from "@/features/vat/compliance";

export const metadata: Metadata = { title: "Purchase–sales register (6.2.1)" };

export default function Page() {
  return (
    <RequirePermission anyOf={["vat.view"]}>
      <Register621 />
    </RequirePermission>
  );
}

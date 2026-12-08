import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { EdiMessagesList } from "@/features/edi/messages";

export const metadata: Metadata = { title: "EDI messages" };

export default function Page() {
  return (
    <RequirePermission anyOf={["supplier.edi.view"]}>
      <EdiMessagesList />
    </RequirePermission>
  );
}

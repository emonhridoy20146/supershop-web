import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { InputCreditTracker } from "@/features/vat/input-credit";

export const metadata: Metadata = { title: "Input credit" };

export default function Page() {
  return (
    <RequirePermission anyOf={["vat.view"]}>
      <InputCreditTracker />
    </RequirePermission>
  );
}

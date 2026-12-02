import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PhoneOrderNew } from "@/features/orders/phone-order";

export const metadata: Metadata = { title: "Phone order" };

export default function Page() {
  return (
    <RequirePermission anyOf={["order.create"]}>
      <PhoneOrderNew />
    </RequirePermission>
  );
}

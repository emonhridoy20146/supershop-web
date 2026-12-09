import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CodHandIn } from "@/features/orders/cod-hand-in";

export const metadata: Metadata = { title: "Cash from riders" };

export default function Page() {
  return (
    <RequirePermission anyOf={["pos.access"]}>
      <CodHandIn />
    </RequirePermission>
  );
}

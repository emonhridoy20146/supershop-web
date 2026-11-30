import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PosPage } from "@/features/pos/pos-page";

export const metadata: Metadata = { title: "POS" };

export default function Page() {
  return (
    <RequirePermission anyOf={["pos.access"]}>
      <PosPage />
    </RequirePermission>
  );
}

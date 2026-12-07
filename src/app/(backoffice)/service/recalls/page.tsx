import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { RecallsList } from "@/features/service/recalls";

export const metadata: Metadata = { title: "Recalls" };

export default function Page() {
  return (
    <RequirePermission anyOf={["product.view"]}>
      <RecallsList />
    </RequirePermission>
  );
}

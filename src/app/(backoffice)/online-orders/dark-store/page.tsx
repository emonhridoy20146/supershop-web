import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { DarkStoreBoard } from "@/features/dark-store/board";

export const metadata: Metadata = { title: "Dark store" };

export default function Page() {
  return (
    <RequirePermission anyOf={["order.view"]}>
      <DarkStoreBoard />
    </RequirePermission>
  );
}

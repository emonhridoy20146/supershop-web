import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { DarkStoreSlotsPage } from "@/features/dark-store/slots";

export const metadata: Metadata = { title: "Pick slots" };

export default function Page() {
  return (
    <RequirePermission anyOf={["warehouse.view"]}>
      <DarkStoreSlotsPage />
    </RequirePermission>
  );
}

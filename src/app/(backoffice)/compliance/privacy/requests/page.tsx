import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { DataRequestsList } from "@/features/privacy/requests";

export const metadata: Metadata = { title: "Data requests" };

export default function Page() {
  return (
    <RequirePermission anyOf={["privacy.view"]}>
      <DataRequestsList />
    </RequirePermission>
  );
}

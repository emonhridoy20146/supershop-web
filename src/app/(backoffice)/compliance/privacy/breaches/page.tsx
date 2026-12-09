import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { BreachesList } from "@/features/privacy/breaches";

export const metadata: Metadata = { title: "Data breaches" };

export default function Page() {
  return (
    <RequirePermission anyOf={["privacy.view"]}>
      <BreachesList />
    </RequirePermission>
  );
}

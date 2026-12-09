import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { BreachReport } from "@/features/privacy/breaches";

export const metadata: Metadata = { title: "Report a data breach" };

export default function Page() {
  return (
    <RequirePermission anyOf={["breach.report"]}>
      <BreachReport />
    </RequirePermission>
  );
}

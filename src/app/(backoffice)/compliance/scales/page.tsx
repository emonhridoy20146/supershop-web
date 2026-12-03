import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ScalesList } from "@/features/compliance/registers";

export const metadata: Metadata = { title: "Weighing scales" };

export default function Page() {
  return (
    <RequirePermission anyOf={["compliance.view"]}>
      <ScalesList />
    </RequirePermission>
  );
}

import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ScaleNew } from "@/features/compliance/registers";

export const metadata: Metadata = { title: "Add a scale" };

export default function Page() {
  return (
    <RequirePermission anyOf={["compliance.manage"]}>
      <ScaleNew />
    </RequirePermission>
  );
}

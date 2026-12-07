import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { RecallNew } from "@/features/service/recalls";

export const metadata: Metadata = { title: "New recall" };

export default function Page() {
  return (
    <RequirePermission anyOf={["recall.manage"]}>
      <RecallNew />
    </RequirePermission>
  );
}

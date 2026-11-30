import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ReorderSuggestions } from "@/features/purchasing/reorder";

export const metadata: Metadata = { title: "Reorder suggestions" };

export default function Page() {
  return (
    <RequirePermission anyOf={["po.view"]}>
      <ReorderSuggestions />
    </RequirePermission>
  );
}

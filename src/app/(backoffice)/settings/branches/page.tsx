import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { BranchesList } from "@/features/settings/branches-list";

export const metadata: Metadata = { title: "Branches" };

export default function Page() {
  return (
    <RequirePermission anyOf={["branch.view"]}>
      <BranchesList />
    </RequirePermission>
  );
}

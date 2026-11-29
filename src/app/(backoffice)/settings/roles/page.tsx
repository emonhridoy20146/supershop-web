import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { RolesList } from "@/features/settings/roles-list";

export const metadata: Metadata = { title: "Roles and permissions" };

export default function Page() {
  return (
    <RequirePermission anyOf={["role.view"]}>
      <RolesList />
    </RequirePermission>
  );
}

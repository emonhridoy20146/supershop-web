import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { UsersList } from "@/features/settings/users-list";

export const metadata: Metadata = { title: "Users" };

export default function Page() {
  return (
    <RequirePermission anyOf={["user.view"]}>
      <UsersList />
    </RequirePermission>
  );
}

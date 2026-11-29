import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { UserNew } from "@/features/settings/user-new";

export const metadata: Metadata = { title: "Add user" };

export default function Page() {
  return (
    <RequirePermission anyOf={["user.create"]}>
      <UserNew />
    </RequirePermission>
  );
}

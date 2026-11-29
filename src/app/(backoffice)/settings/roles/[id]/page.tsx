import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { RolePage } from "@/features/settings/role-page";

export const metadata: Metadata = { title: "Role" };

export default async function Page({ params }: PageProps<"/settings/roles/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["role.view"]}>
      <RolePage id={id} />
    </RequirePermission>
  );
}

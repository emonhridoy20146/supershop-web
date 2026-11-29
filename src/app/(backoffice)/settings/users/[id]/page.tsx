import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { UserPage } from "@/features/settings/user-page";

export const metadata: Metadata = { title: "User" };

export default async function Page({ params }: PageProps<"/settings/users/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["user.view"]}>
      <UserPage id={id} />
    </RequirePermission>
  );
}

import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ActivityPage } from "@/features/privacy/register";

export const metadata: Metadata = { title: "Processing activity" };

export default async function Page({ params }: PageProps<"/compliance/privacy/register/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["privacy.view"]}>
      <ActivityPage id={id} />
    </RequirePermission>
  );
}

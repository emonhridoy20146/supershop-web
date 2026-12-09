import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ActivityEdit } from "@/features/privacy/register";

export const metadata: Metadata = { title: "Change a processing activity" };

export default async function Page({
  params,
}: PageProps<"/compliance/privacy/register/[id]/edit">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["privacy.manage"]}>
      <ActivityEdit id={id} />
    </RequirePermission>
  );
}

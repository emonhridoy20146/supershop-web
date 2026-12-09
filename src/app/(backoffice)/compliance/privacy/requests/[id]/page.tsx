import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { DataRequestPage } from "@/features/privacy/requests";

export const metadata: Metadata = { title: "Data request" };

export default async function Page({ params }: PageProps<"/compliance/privacy/requests/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["privacy.view"]}>
      <DataRequestPage id={id} />
    </RequirePermission>
  );
}

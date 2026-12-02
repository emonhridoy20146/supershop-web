import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SerialPage } from "@/features/serials/serials";

export const metadata: Metadata = { title: "Serial" };

export default async function Page({ params }: PageProps<"/inventory/serials/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["serial.view"]}>
      <SerialPage id={id} />
    </RequirePermission>
  );
}

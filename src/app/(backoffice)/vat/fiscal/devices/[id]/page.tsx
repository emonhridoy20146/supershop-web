import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { FiscalDevicePage } from "@/features/fiscal/device-page";

export const metadata: Metadata = { title: "Fiscal device" };

export default async function Page({ params }: PageProps<"/vat/fiscal/devices/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["fiscal_device.manage"]}>
      <FiscalDevicePage id={id} />
    </RequirePermission>
  );
}

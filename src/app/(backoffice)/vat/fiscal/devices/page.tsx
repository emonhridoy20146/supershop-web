import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { FiscalDevicesList } from "@/features/fiscal/devices";

export const metadata: Metadata = { title: "Fiscal devices" };

export default function Page() {
  return (
    <RequirePermission anyOf={["fiscal_device.manage"]}>
      <FiscalDevicesList />
    </RequirePermission>
  );
}

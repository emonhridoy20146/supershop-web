import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SerialsScreen } from "@/features/serials/serials";

export const metadata: Metadata = { title: "Serials" };

export default function Page() {
  return (
    <RequirePermission anyOf={["serial.view"]}>
      <SerialsScreen />
    </RequirePermission>
  );
}

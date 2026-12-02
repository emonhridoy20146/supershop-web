import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { HandheldReceive } from "@/features/handheld/receive";
import { HandheldShell } from "@/features/handheld/shell";

export const metadata: Metadata = { title: "Receive" };

export default function Page() {
  return (
    <HandheldShell title="Receive">
      <RequirePermission anyOf={["shipment.receive"]}>
        <HandheldReceive />
      </RequirePermission>
    </HandheldShell>
  );
}

import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { RepackNew } from "@/features/inventory/repack-new";

export const metadata: Metadata = { title: "Repack" };

export default function Page() {
  return (
    <RequirePermission anyOf={["repack.create"]}>
      <RepackNew />
    </RequirePermission>
  );
}

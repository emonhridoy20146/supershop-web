import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { LicencesList } from "@/features/compliance/registers";

export const metadata: Metadata = { title: "Licences" };

export default function Page() {
  return (
    <RequirePermission anyOf={["compliance.view"]}>
      <LicencesList />
    </RequirePermission>
  );
}

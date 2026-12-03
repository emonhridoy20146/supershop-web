import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CoefficientEditor } from "@/features/vat/coefficients";

export const metadata: Metadata = { title: "New Mushak 4.3 declaration" };

export default function Page() {
  return (
    <RequirePermission anyOf={["vat.adjust"]}>
      <CoefficientEditor />
    </RequirePermission>
  );
}

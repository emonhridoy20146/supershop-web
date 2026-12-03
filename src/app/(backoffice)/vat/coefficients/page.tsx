import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CoefficientsList } from "@/features/vat/coefficients";

export const metadata: Metadata = { title: "Mushak 4.3 declarations" };

export default function Page() {
  return (
    <RequirePermission anyOf={["vat.view"]}>
      <CoefficientsList />
    </RequirePermission>
  );
}

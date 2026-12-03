import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CoefficientPriceCheck } from "@/features/vat/coefficients";

export const metadata: Metadata = { title: "Mushak 4.3 price check" };

export default function Page() {
  return (
    <RequirePermission anyOf={["vat.view"]}>
      <CoefficientPriceCheck />
    </RequirePermission>
  );
}

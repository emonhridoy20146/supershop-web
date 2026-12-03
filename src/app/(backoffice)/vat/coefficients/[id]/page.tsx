import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CoefficientPage } from "@/features/vat/coefficients";

export const metadata: Metadata = { title: "Mushak 4.3 declaration" };

export default async function Page({ params }: PageProps<"/vat/coefficients/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["vat.view"]}>
      <CoefficientPage id={id} />
    </RequirePermission>
  );
}

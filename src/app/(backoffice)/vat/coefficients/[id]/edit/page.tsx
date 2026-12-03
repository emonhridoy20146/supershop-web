import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CoefficientEdit } from "@/features/vat/coefficients";

export const metadata: Metadata = { title: "Edit Mushak 4.3 declaration" };

export default async function Page({ params }: PageProps<"/vat/coefficients/[id]/edit">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["vat.adjust"]}>
      <CoefficientEdit id={id} />
    </RequirePermission>
  );
}

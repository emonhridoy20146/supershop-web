import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { WithholdingPage } from "@/features/finance/withholding";

export const metadata: Metadata = { title: "Withheld amount" };

export default async function Page({ params }: PageProps<"/accounting/withholding/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["withholding.view"]}>
      <WithholdingPage id={id} />
    </RequirePermission>
  );
}

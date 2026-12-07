import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { RecallPage } from "@/features/service/recalls";

export const metadata: Metadata = { title: "Recall" };

export default async function Page({ params }: PageProps<"/service/recalls/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["product.view"]}>
      <RecallPage id={id} />
    </RequirePermission>
  );
}

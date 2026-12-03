import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { MaternityPage } from "@/features/hr/statutory-pay";

export const metadata: Metadata = { title: "Maternity leave" };

export default async function Page({ params }: PageProps<"/hr/maternity/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["leave.view"]}>
      <MaternityPage id={id} />
    </RequirePermission>
  );
}

import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { HrCasePage } from "@/features/hr/compliance";

export const metadata: Metadata = { title: "Complaint" };

export default async function Page({ params }: PageProps<"/hr/cases/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["hr.case.manage"]}>
      <HrCasePage id={id} />
    </RequirePermission>
  );
}

import type { Metadata } from "next";
import { reportDefinition } from "@supershop/shared";
import { RequirePermission } from "@/features/auth/require-permission";
import { ReportView } from "@/features/reports/report-view";

export async function generateMetadata({ params }: PageProps<"/reports/[key]">): Promise<Metadata> {
  const { key } = await params;
  return { title: reportDefinition(key)?.title ?? "Report" };
}

export default async function Page({ params }: PageProps<"/reports/[key]">) {
  const { key } = await params;
  return (
    <RequirePermission
      anyOf={[
        "report.sales",
        "report.stock",
        "report.purchase",
        "report.cashier",
        "report.accounting",
        "report.profit",
      ]}
    >
      <ReportView reportKey={key} />
    </RequirePermission>
  );
}

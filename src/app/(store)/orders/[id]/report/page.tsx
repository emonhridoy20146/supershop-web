import type { Metadata } from "next";
import { ReportProblemPage } from "@/features/store/problems";

export const metadata: Metadata = { title: "Report a problem" };

export default async function Page({ params, searchParams }: PageProps<"/orders/[id]/report">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const item = typeof query.item === "string" ? query.item : undefined;
  return <ReportProblemPage orderId={id} itemId={item} />;
}

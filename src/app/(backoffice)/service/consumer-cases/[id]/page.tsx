import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ConsumerCasePage } from "@/features/service/cases";

export const metadata: Metadata = { title: "Consumer case" };

export default async function Page({ params }: PageProps<"/service/consumer-cases/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["consumer_case.view"]}>
      <ConsumerCasePage id={id} />
    </RequirePermission>
  );
}

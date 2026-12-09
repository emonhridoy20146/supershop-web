import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { BreachPage } from "@/features/privacy/breaches";

export const metadata: Metadata = { title: "Data breach" };

export default async function Page({ params }: PageProps<"/compliance/privacy/breaches/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["privacy.view"]}>
      <BreachPage id={id} />
    </RequirePermission>
  );
}

import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { EdiConnectionNew } from "@/features/edi/connections";

export const metadata: Metadata = { title: "Connect a supplier by EDI" };

export default async function Page({ searchParams }: PageProps<"/purchasing/edi/new">) {
  const { supplier } = await searchParams;
  return (
    <RequirePermission anyOf={["supplier.edi.manage"]}>
      <EdiConnectionNew supplierId={typeof supplier === "string" ? supplier : undefined} />
    </RequirePermission>
  );
}

import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ClaimForm } from "@/features/procurement/claim-form";

export const metadata: Metadata = { title: "New supplier claim" };

export default async function Page({ searchParams }: PageProps<"/purchasing/claims/new">) {
  const { supplier, refType, refId } = await searchParams;
  const one = (value: string | string[] | undefined) =>
    typeof value === "string" && value ? value : undefined;
  return (
    <RequirePermission anyOf={["claim.manage"]}>
      <ClaimForm supplierId={one(supplier)} refType={one(refType)} refId={one(refId)} />
    </RequirePermission>
  );
}

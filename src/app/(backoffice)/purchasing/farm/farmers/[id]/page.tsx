import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { FarmerPage } from "@/features/farm/farmers";

export const metadata: Metadata = { title: "Farmer" };

export default async function Page({ params }: PageProps<"/purchasing/farm/farmers/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["farm.manage", "farm.collect"]}>
      <FarmerPage id={id} />
    </RequirePermission>
  );
}

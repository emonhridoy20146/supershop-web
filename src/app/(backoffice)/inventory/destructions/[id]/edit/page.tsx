import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { DestructionEdit } from "@/features/inventory/destructions";

export const metadata: Metadata = { title: "Edit destruction" };

export default async function Page({ params }: PageProps<"/inventory/destructions/[id]/edit">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["destruction.create"]}>
      <DestructionEdit id={id} />
    </RequirePermission>
  );
}

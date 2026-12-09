import type { Metadata } from "next";
import { EditSop } from "@/features/assistant/sops";
import { RequirePermission } from "@/features/auth/require-permission";

export const metadata: Metadata = { title: "Edit SOP document" };

export default async function Page({ params }: PageProps<"/assistant/sops/[id]/edit">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["sop.manage"]}>
      <EditSop id={id} />
    </RequirePermission>
  );
}

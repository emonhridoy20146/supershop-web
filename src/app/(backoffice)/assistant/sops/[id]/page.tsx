import type { Metadata } from "next";
import { SopPage } from "@/features/assistant/sops";
import { RequirePermission } from "@/features/auth/require-permission";

export const metadata: Metadata = { title: "SOP document" };

export default async function Page({ params }: PageProps<"/assistant/sops/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["assistant.use"]}>
      <SopPage id={id} />
    </RequirePermission>
  );
}

import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { EdiMessagePage } from "@/features/edi/messages";

export const metadata: Metadata = { title: "EDI message" };

export default async function Page({ params }: PageProps<"/purchasing/edi/messages/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["supplier.edi.view"]}>
      <EdiMessagePage id={id} />
    </RequirePermission>
  );
}

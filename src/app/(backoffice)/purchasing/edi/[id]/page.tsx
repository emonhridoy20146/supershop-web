import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { EdiConnectionPage } from "@/features/edi/connections";

export const metadata: Metadata = { title: "EDI connection" };

export default async function Page({ params }: PageProps<"/purchasing/edi/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["supplier.edi.view"]}>
      <EdiConnectionPage id={id} />
    </RequirePermission>
  );
}

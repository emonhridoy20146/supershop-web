import type { Metadata } from "next";
import { JournalEntryPage } from "@/features/accounting/journals";
import { RequirePermission } from "@/features/auth/require-permission";

export const metadata: Metadata = { title: "Journal entry" };

export default async function Page({ params }: PageProps<"/accounting/journals/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["account.view"]}>
      <JournalEntryPage id={id} />
    </RequirePermission>
  );
}

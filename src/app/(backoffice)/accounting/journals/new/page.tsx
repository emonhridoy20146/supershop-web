import type { Metadata } from "next";
import { JournalEntryNew } from "@/features/accounting/journals";
import { RequirePermission } from "@/features/auth/require-permission";

export const metadata: Metadata = { title: "Manual journal entry" };

export default function Page() {
  return (
    <RequirePermission anyOf={["journal.create"]}>
      <JournalEntryNew />
    </RequirePermission>
  );
}

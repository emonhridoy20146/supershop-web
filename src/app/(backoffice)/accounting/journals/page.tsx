import type { Metadata } from "next";
import { JournalEntries } from "@/features/accounting/journals";
import { RequirePermission } from "@/features/auth/require-permission";

export const metadata: Metadata = { title: "Journal entries" };

export default function Page() {
  return (
    <RequirePermission anyOf={["account.view"]}>
      <JournalEntries />
    </RequirePermission>
  );
}

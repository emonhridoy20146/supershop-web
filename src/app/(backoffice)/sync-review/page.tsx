import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SyncReviewList } from "@/features/desktop-sync/sync-review";

export const metadata: Metadata = { title: "Sync review" };

export default function Page() {
  return (
    <RequirePermission anyOf={["sync.review"]}>
      <SyncReviewList />
    </RequirePermission>
  );
}

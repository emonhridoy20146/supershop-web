import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SyncFlagPage } from "@/features/desktop-sync/sync-review";

export const metadata: Metadata = { title: "Sync flag" };

export default async function Page({ params }: PageProps<"/sync-review/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["sync.review"]}>
      <SyncFlagPage id={id} />
    </RequirePermission>
  );
}

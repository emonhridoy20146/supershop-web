import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CollectionsList } from "@/features/credit/collections";

export const metadata: Metadata = { title: "Collections" };

export default function Page() {
  return (
    <RequirePermission anyOf={["credit.view"]}>
      <CollectionsList />
    </RequirePermission>
  );
}

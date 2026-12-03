import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { FarmCollectionNew } from "@/features/farm/collections";

export const metadata: Metadata = { title: "Receive produce" };

export default function Page() {
  return (
    <RequirePermission anyOf={["farm.collect"]}>
      <FarmCollectionNew />
    </RequirePermission>
  );
}

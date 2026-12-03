import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { FarmCollectionNew } from "@/features/farm/collections";
import { HandheldShell } from "@/features/handheld/shell";

export const metadata: Metadata = { title: "Farm produce" };

export default function Page() {
  return (
    <HandheldShell title="Farm produce">
      <RequirePermission anyOf={["farm.collect"]}>
        <FarmCollectionNew handheld />
      </RequirePermission>
    </HandheldShell>
  );
}

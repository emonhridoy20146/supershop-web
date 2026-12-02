import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { HandheldPick } from "@/features/handheld/pick";
import { HandheldShell } from "@/features/handheld/shell";

export const metadata: Metadata = { title: "Pick" };

export default function Page() {
  return (
    <HandheldShell title="Pick">
      <RequirePermission anyOf={["pick.perform"]}>
        <HandheldPick />
      </RequirePermission>
    </HandheldShell>
  );
}

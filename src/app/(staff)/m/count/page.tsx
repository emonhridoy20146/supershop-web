import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { HandheldCount } from "@/features/handheld/count";
import { HandheldShell } from "@/features/handheld/shell";

export const metadata: Metadata = { title: "Count" };

export default function Page() {
  return (
    <HandheldShell title="Count">
      <RequirePermission anyOf={["stock.count"]}>
        <HandheldCount />
      </RequirePermission>
    </HandheldShell>
  );
}

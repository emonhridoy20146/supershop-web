import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { HandheldPutaway } from "@/features/handheld/putaway";
import { HandheldShell } from "@/features/handheld/shell";

export const metadata: Metadata = { title: "Put-away" };

export default function Page() {
  return (
    <HandheldShell title="Put-away">
      <RequirePermission anyOf={["putaway.perform"]}>
        <HandheldPutaway />
      </RequirePermission>
    </HandheldShell>
  );
}

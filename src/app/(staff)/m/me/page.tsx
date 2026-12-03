import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { HandheldShell } from "@/features/handheld/shell";
import { SelfService } from "@/features/hr/self-service";

export const metadata: Metadata = { title: "Me" };

export default function Page() {
  return (
    <HandheldShell title="Me">
      <RequirePermission anyOf={["hr.self"]}>
        <SelfService />
      </RequirePermission>
    </HandheldShell>
  );
}

import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { FieldDay } from "@/features/field-sales/field-day";
import { HandheldShell } from "@/features/handheld/shell";

export const metadata: Metadata = { title: "Field sales" };

export default function Page() {
  return (
    <HandheldShell title="Field sales">
      <RequirePermission anyOf={["field_sales.access"]}>
        <FieldDay />
      </RequirePermission>
    </HandheldShell>
  );
}

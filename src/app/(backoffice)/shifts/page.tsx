import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ShiftsList } from "@/features/shifts/shifts";

export const metadata: Metadata = { title: "Shifts" };

export default function Page() {
  return (
    <RequirePermission anyOf={["shift.view", "shift.operate"]}>
      <ShiftsList />
    </RequirePermission>
  );
}

import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ShiftPage } from "@/features/shifts/shifts";

export const metadata: Metadata = { title: "Shift" };

export default async function Page({ params }: PageProps<"/shifts/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["shift.view", "shift.operate"]}>
      <ShiftPage id={id} />
    </RequirePermission>
  );
}

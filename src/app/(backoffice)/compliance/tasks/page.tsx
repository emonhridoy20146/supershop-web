import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { TasksList } from "@/features/compliance/work";

export const metadata: Metadata = { title: "Renewals" };

export default function Page() {
  return (
    <RequirePermission anyOf={["compliance.view"]}>
      <TasksList />
    </RequirePermission>
  );
}

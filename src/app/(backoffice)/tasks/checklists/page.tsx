import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { TaskTemplatesList } from "@/features/workflow/task-templates";

export const metadata: Metadata = { title: "Recurring checklists" };

export default function Page() {
  return (
    <RequirePermission anyOf={["task.manage"]}>
      <TaskTemplatesList />
    </RequirePermission>
  );
}

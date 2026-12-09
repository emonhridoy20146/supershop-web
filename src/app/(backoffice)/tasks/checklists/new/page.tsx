import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { TaskTemplateEditor } from "@/features/workflow/task-template-editor";

export const metadata: Metadata = { title: "New recurring checklist" };

export default function Page() {
  return (
    <RequirePermission anyOf={["task.manage"]}>
      <TaskTemplateEditor />
    </RequirePermission>
  );
}

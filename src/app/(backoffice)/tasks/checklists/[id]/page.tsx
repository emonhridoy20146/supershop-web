import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { TaskTemplateEditor } from "@/features/workflow/task-template-editor";

export const metadata: Metadata = { title: "Recurring checklist" };

export default async function Page({ params }: PageProps<"/tasks/checklists/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["task.manage"]}>
      <TaskTemplateEditor id={id} />
    </RequirePermission>
  );
}

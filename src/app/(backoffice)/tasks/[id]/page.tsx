import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { TaskPage } from "@/features/workflow/task-page";

export const metadata: Metadata = { title: "Task" };

export default async function Page({ params }: PageProps<"/tasks/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["task.view"]}>
      <TaskPage id={id} />
    </RequirePermission>
  );
}

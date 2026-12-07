import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { TasksList } from "@/features/workflow/tasks";

export const metadata: Metadata = { title: "Tasks" };

export default function Page() {
  return (
    <RequirePermission anyOf={["task.view"]}>
      <TasksList />
    </RequirePermission>
  );
}

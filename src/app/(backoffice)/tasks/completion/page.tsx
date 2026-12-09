import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { TaskCompletion } from "@/features/workflow/task-completion";

export const metadata: Metadata = { title: "Task completion" };

export default function Page() {
  return (
    <RequirePermission anyOf={["task.manage"]}>
      <TaskCompletion />
    </RequirePermission>
  );
}

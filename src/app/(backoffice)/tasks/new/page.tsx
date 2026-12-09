import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { docRefTypeOf } from "@/features/workflow/model";
import { TaskNew } from "@/features/workflow/task-new";

export const metadata: Metadata = { title: "New task" };

export default async function Page({ searchParams }: PageProps<"/tasks/new">) {
  const { refType, refId } = await searchParams;
  const type = typeof refType === "string" ? docRefTypeOf(refType) : null;
  const id = typeof refId === "string" && refId ? refId : null;
  return (
    <RequirePermission anyOf={["task.manage"]}>
      <TaskNew refType={type} refId={type ? id : null} />
    </RequirePermission>
  );
}

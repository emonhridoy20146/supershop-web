import { TasksNav } from "@/features/workflow/tasks-nav";

export default function TasksLayout({ children }: LayoutProps<"/tasks">) {
  return (
    <>
      <TasksNav />
      {children}
    </>
  );
}

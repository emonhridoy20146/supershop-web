import { TasksNav } from "@/features/workflow/tasks";

export default function TasksLayout({ children }: LayoutProps<"/tasks">) {
  return (
    <>
      <TasksNav />
      {children}
    </>
  );
}

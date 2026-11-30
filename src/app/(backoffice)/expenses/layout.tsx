import { ExpensesNav } from "@/features/expenses/expenses-nav";

export default function ExpensesLayout({ children }: LayoutProps<"/expenses">) {
  return (
    <>
      <ExpensesNav />
      {children}
    </>
  );
}

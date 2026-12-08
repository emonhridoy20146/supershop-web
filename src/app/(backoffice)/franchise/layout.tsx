import { FranchiseNav } from "@/features/investors/nav";

export default function FranchiseLayout({ children }: LayoutProps<"/franchise">) {
  return (
    <>
      <FranchiseNav />
      {children}
    </>
  );
}

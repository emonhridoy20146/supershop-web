import { WithholdingNav } from "@/features/finance/withholding-nav";

export default function WithholdingLayout({ children }: LayoutProps<"/accounting/withholding">) {
  return (
    <>
      <WithholdingNav />
      {children}
    </>
  );
}

import { WithholdingNav } from "@/features/finance/withholding";

export default function WithholdingLayout({ children }: LayoutProps<"/accounting/withholding">) {
  return (
    <>
      <WithholdingNav />
      {children}
    </>
  );
}

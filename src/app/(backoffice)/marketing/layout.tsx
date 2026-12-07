import { MarketingNav } from "@/features/marketing/nav";

export default function MarketingLayout({ children }: LayoutProps<"/marketing">) {
  return (
    <>
      <MarketingNav />
      {children}
    </>
  );
}

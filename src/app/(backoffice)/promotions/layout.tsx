import { PromotionsNav } from "@/features/promotion-funders/promotions-nav";

export default function PromotionsLayout({ children }: LayoutProps<"/promotions">) {
  return (
    <>
      <PromotionsNav />
      {children}
    </>
  );
}

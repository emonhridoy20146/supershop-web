import { ProductionNav } from "@/features/production/production-nav";

export default function ProductionLayout({ children }: LayoutProps<"/production">) {
  return (
    <>
      <ProductionNav />
      {children}
    </>
  );
}

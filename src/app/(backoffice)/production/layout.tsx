import { ProductionNav } from "@/features/production/recipes";

export default function ProductionLayout({ children }: LayoutProps<"/production">) {
  return (
    <>
      <ProductionNav />
      {children}
    </>
  );
}

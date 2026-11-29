import { CatalogNav } from "@/features/catalog/catalog-nav";

export default function CatalogLayout({ children }: LayoutProps<"/products">) {
  return (
    <>
      <CatalogNav />
      {children}
    </>
  );
}

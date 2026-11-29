import { InventoryNav } from "@/features/inventory/inventory-nav";

export default function InventoryLayout({ children }: LayoutProps<"/inventory">) {
  return (
    <>
      <InventoryNav />
      {children}
    </>
  );
}

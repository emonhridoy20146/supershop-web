import type { Metadata } from "next";
import { WarehouseIndex } from "@/features/warehouse/nav";

export const metadata: Metadata = { title: "Warehouse" };

export default function Page() {
  return <WarehouseIndex />;
}

import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ShelfReport } from "@/features/shelf/shelf-report";

export const metadata: Metadata = { title: "Shelf report" };

export default function Page() {
  return (
    <RequirePermission anyOf={["stock.view"]}>
      <ShelfReport />
    </RequirePermission>
  );
}

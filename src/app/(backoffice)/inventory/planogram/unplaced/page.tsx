import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { UnplacedList } from "@/features/shelf/shelf-report";

export const metadata: Metadata = { title: "Not on a shelf" };

export default function Page() {
  return (
    <RequirePermission anyOf={["stock.view"]}>
      <UnplacedList />
    </RequirePermission>
  );
}

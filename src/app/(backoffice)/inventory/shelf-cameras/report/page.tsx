import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ShelfPilotReport } from "@/features/shelf-cameras/report";

export const metadata: Metadata = { title: "Shelf camera pilot" };

export default function Page() {
  return (
    <RequirePermission anyOf={["shelf_camera.view"]}>
      <ShelfPilotReport />
    </RequirePermission>
  );
}

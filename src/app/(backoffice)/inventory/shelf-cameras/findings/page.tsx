import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { FindingsScreen } from "@/features/shelf-cameras/cameras";

export const metadata: Metadata = { title: "Shelf findings" };

export default function Page() {
  return (
    <RequirePermission anyOf={["shelf_camera.view"]}>
      <FindingsScreen />
    </RequirePermission>
  );
}

import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ShelfCamerasList } from "@/features/shelf-cameras/cameras";

export const metadata: Metadata = { title: "Shelf cameras" };

export default function Page() {
  return (
    <RequirePermission anyOf={["shelf_camera.view"]}>
      <ShelfCamerasList />
    </RequirePermission>
  );
}

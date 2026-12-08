import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PicturesScreen } from "@/features/shelf-cameras/captures";

export const metadata: Metadata = { title: "Shelf pictures" };

export default function Page() {
  return (
    <RequirePermission anyOf={["shelf_camera.view"]}>
      <PicturesScreen />
    </RequirePermission>
  );
}

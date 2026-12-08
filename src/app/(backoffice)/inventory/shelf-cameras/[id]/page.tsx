import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ShelfCameraPage } from "@/features/shelf-cameras/camera-page";

export const metadata: Metadata = { title: "Shelf camera" };

export default async function Page({ params }: PageProps<"/inventory/shelf-cameras/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["shelf_camera.view"]}>
      <ShelfCameraPage id={id} />
    </RequirePermission>
  );
}

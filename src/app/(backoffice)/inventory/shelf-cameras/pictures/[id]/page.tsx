import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PicturePage } from "@/features/shelf-cameras/captures";

export const metadata: Metadata = { title: "Shelf picture" };

export default async function Page({
  params,
}: PageProps<"/inventory/shelf-cameras/pictures/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["shelf_camera.view"]}>
      <PicturePage id={id} />
    </RequirePermission>
  );
}

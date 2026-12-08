import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PlaylistPage } from "@/features/display-ads/playlist-editor";

export const metadata: Metadata = { title: "Playlist" };

export default async function Page({ params }: PageProps<"/marketing/display-ads/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["display.manage"]}>
      <PlaylistPage id={id} />
    </RequirePermission>
  );
}

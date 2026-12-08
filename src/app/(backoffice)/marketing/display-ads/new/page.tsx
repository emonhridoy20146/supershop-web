import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { NewPlaylistPage } from "@/features/display-ads/playlist-editor";

export const metadata: Metadata = { title: "New playlist" };

export default function Page() {
  return (
    <RequirePermission anyOf={["display.manage"]}>
      <NewPlaylistPage />
    </RequirePermission>
  );
}

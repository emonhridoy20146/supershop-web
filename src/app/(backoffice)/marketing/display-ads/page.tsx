import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { DisplayPlaylists } from "@/features/display-ads/playlists";

export const metadata: Metadata = { title: "Screen ads" };

export default function Page() {
  return (
    <RequirePermission anyOf={["display.manage"]}>
      <DisplayPlaylists />
    </RequirePermission>
  );
}

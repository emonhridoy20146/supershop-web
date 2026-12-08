import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SignageScreens } from "@/features/display-ads/screens";

export const metadata: Metadata = { title: "In-store screens" };

export default function Page() {
  return (
    <RequirePermission anyOf={["display.manage"]}>
      <SignageScreens />
    </RequirePermission>
  );
}

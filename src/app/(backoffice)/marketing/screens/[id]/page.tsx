import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ScreenPage } from "@/features/display-ads/screen-page";

export const metadata: Metadata = { title: "In-store screen" };

export default async function Page({ params }: PageProps<"/marketing/screens/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["display.manage"]}>
      <ScreenPage id={id} />
    </RequirePermission>
  );
}

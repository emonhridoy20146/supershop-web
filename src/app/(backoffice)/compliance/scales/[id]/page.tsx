import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ScalePage } from "@/features/compliance/scale-page";

export const metadata: Metadata = { title: "Scale" };

export default async function Page({ params }: PageProps<"/compliance/scales/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["compliance.view"]}>
      <ScalePage id={id} />
    </RequirePermission>
  );
}

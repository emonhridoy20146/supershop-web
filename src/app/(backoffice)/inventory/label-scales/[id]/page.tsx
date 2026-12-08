import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { LabelScalePage } from "@/features/label-scales/scale-page";

export const metadata: Metadata = { title: "Label scale" };

export default async function Page({ params }: PageProps<"/inventory/label-scales/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["label_scale.manage", "label_scale.sync"]}>
      <LabelScalePage id={id} />
    </RequirePermission>
  );
}

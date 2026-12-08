import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { LabelScalesList } from "@/features/label-scales/scales";

export const metadata: Metadata = { title: "Label scales" };

export default function Page() {
  return (
    <RequirePermission anyOf={["label_scale.manage", "label_scale.sync"]}>
      <LabelScalesList />
    </RequirePermission>
  );
}

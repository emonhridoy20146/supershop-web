import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ShelfLabels } from "@/features/shelf/shelf-labels";

export const metadata: Metadata = { title: "Shelf labels" };

export default function Page() {
  return (
    <RequirePermission anyOf={["esl.manage"]}>
      <ShelfLabels />
    </RequirePermission>
  );
}

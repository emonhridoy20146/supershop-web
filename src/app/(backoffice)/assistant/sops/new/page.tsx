import type { Metadata } from "next";
import { NewSop } from "@/features/assistant/sops";
import { RequirePermission } from "@/features/auth/require-permission";

export const metadata: Metadata = { title: "New SOP document" };

export default function Page() {
  return (
    <RequirePermission anyOf={["sop.manage"]}>
      <NewSop />
    </RequirePermission>
  );
}

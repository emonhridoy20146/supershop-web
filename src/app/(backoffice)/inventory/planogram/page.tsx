import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { FixturesList } from "@/features/shelf/fixtures";

export const metadata: Metadata = { title: "Planogram" };

export default function Page() {
  return (
    <RequirePermission anyOf={["product.view"]}>
      <FixturesList />
    </RequirePermission>
  );
}

import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { FixturePage } from "@/features/shelf/fixture-page";

export const metadata: Metadata = { title: "Fixture" };

export default async function Page({ params }: PageProps<"/inventory/planogram/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["product.view"]}>
      <FixturePage id={id} />
    </RequirePermission>
  );
}

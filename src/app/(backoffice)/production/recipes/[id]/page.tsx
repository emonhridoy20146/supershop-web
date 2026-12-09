import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { RecipePage } from "@/features/production/recipe-page";

export const metadata: Metadata = { title: "Recipe" };

export default async function Page({ params }: PageProps<"/production/recipes/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["production.view"]}>
      <RecipePage id={id} />
    </RequirePermission>
  );
}

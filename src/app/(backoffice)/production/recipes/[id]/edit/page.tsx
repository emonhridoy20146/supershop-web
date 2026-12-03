import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { RecipeEdit } from "@/features/production/recipes";

export const metadata: Metadata = { title: "Edit recipe" };

export default async function Page({ params }: PageProps<"/production/recipes/[id]/edit">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["production.manage"]}>
      <RecipeEdit id={id} />
    </RequirePermission>
  );
}

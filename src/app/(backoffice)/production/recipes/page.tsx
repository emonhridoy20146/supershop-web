import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { RecipesList } from "@/features/production/recipes";

export const metadata: Metadata = { title: "Recipes" };

export default function Page() {
  return (
    <RequirePermission anyOf={["production.view"]}>
      <RecipesList />
    </RequirePermission>
  );
}

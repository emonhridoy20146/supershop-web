import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { RecipeNew } from "@/features/production/recipe-form";

export const metadata: Metadata = { title: "New recipe" };

export default function Page() {
  return (
    <RequirePermission anyOf={["production.manage"]}>
      <RecipeNew />
    </RequirePermission>
  );
}

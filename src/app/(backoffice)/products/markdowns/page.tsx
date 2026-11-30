import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { MarkdownSuggestions } from "@/features/catalog/markdowns";

export const metadata: Metadata = { title: "Near-expiry markdowns" };

export default function Page() {
  return (
    <RequirePermission anyOf={["product.view"]}>
      <MarkdownSuggestions />
    </RequirePermission>
  );
}

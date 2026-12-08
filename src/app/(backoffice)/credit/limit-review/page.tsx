import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CreditLimitReview } from "@/features/credit/limit-review";

export const metadata: Metadata = { title: "Credit limit review" };

export default function Page() {
  return (
    <RequirePermission anyOf={["credit.view"]}>
      <CreditLimitReview />
    </RequirePermission>
  );
}

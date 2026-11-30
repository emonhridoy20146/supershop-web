import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CreditProvisions } from "@/features/credit/provisions";

export const metadata: Metadata = { title: "Doubtful-debt provision" };

export default function Page() {
  return (
    <RequirePermission anyOf={["credit.write_off"]}>
      <CreditProvisions />
    </RequirePermission>
  );
}

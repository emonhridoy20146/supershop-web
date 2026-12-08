import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ConsumerCasesList } from "@/features/service/cases";

export const metadata: Metadata = { title: "Consumer cases" };

export default function Page() {
  return (
    <RequirePermission anyOf={["consumer_case.view"]}>
      <ConsumerCasesList />
    </RequirePermission>
  );
}

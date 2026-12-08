import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ConsumerCaseNew } from "@/features/service/cases";

export const metadata: Metadata = { title: "Log a consumer case" };

export default function Page() {
  return (
    <RequirePermission anyOf={["consumer_case.manage"]}>
      <ConsumerCaseNew />
    </RequirePermission>
  );
}

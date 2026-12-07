import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { FeatureFlagsPage } from "@/features/platform/feature-flags";

export const metadata: Metadata = { title: "Feature flags" };

export default function Page() {
  return (
    <RequirePermission anyOf={["feature_flag.manage"]}>
      <FeatureFlagsPage />
    </RequirePermission>
  );
}

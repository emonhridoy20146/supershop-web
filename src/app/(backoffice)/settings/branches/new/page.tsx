import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { RequirePermission } from "@/features/auth/require-permission";
import { BranchForm } from "@/features/settings/branch-form";

export const metadata: Metadata = { title: "Add branch" };

export default function Page() {
  return (
    <RequirePermission anyOf={["branch.manage"]}>
      <PageHeader
        title="Add branch"
        breadcrumbs={[
          { label: "Settings", href: "/settings" },
          { label: "Branches", href: "/settings/branches" },
          { label: "Add" },
        ]}
      />
      <BranchForm branch={null} canEdit />
    </RequirePermission>
  );
}

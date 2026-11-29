import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { BranchPage } from "@/features/settings/branch-page";

export const metadata: Metadata = { title: "Branch" };

export default async function Page({ params }: PageProps<"/settings/branches/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["branch.view"]}>
      <BranchPage id={id} />
    </RequirePermission>
  );
}

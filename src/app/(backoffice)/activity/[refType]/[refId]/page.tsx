import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RequirePermission } from "@/features/auth/require-permission";
import { DocumentActivityPage } from "@/features/workflow/activity";
import { docRefTypeOf } from "@/features/workflow/model";

export const metadata: Metadata = { title: "Activity" };

export default async function Page({ params }: PageProps<"/activity/[refType]/[refId]">) {
  const { refType, refId } = await params;
  const type = docRefTypeOf(refType);
  if (!type) notFound();
  return (
    <RequirePermission anyOf={["task.view"]}>
      <DocumentActivityPage refType={type} refId={refId} />
    </RequirePermission>
  );
}

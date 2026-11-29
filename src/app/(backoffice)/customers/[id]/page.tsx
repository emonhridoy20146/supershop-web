import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CustomerPage } from "@/features/customers/customer-page";

export const metadata: Metadata = { title: "Customer" };

export default async function Page({ params }: PageProps<"/customers/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["customer.view"]}>
      <CustomerPage id={id} />
    </RequirePermission>
  );
}

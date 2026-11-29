import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CustomerEdit } from "@/features/customers/customer-form";

export const metadata: Metadata = { title: "Edit customer" };

export default async function Page({ params }: PageProps<"/customers/[id]/edit">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["customer.update"]}>
      <CustomerEdit id={id} />
    </RequirePermission>
  );
}

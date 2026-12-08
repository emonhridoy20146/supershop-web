import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ServiceHome } from "@/features/service/nav";

export const metadata: Metadata = { title: "Customer service" };

export default function Page() {
  return (
    <RequirePermission anyOf={["ticket.view", "product.view", "consumer_case.view"]}>
      <ServiceHome />
    </RequirePermission>
  );
}

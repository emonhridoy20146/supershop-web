import { RequirePermission } from "@/features/auth/require-permission";
import { CouriersNav } from "@/features/couriers/nav";

/** Bookings need `courier.view`; remittances `payment_gateway.reconcile` (D-171). */
export default function CouriersLayout({ children }: LayoutProps<"/couriers">) {
  return (
    <RequirePermission anyOf={["courier.view", "payment_gateway.reconcile"]}>
      <CouriersNav />
      {children}
    </RequirePermission>
  );
}

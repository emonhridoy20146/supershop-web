import { RequirePermission } from "@/features/auth/require-permission";
import { OnlinePaymentsNav } from "@/features/online-payments/nav";

/** Everything under online payments needs `payment_gateway.view` (D-170). */
export default function OnlinePaymentsLayout({ children }: LayoutProps<"/payments/online">) {
  return (
    <RequirePermission anyOf={["payment_gateway.view"]}>
      <OnlinePaymentsNav />
      {children}
    </RequirePermission>
  );
}

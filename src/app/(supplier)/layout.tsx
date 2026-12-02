import { SupplierShell } from "@/features/supplier-portal/shell";

/** The supplier portal (SUP-01…06, D-124): its own frame, outside the back office. */
export default function SupplierLayout({ children }: LayoutProps<"/">) {
  return <SupplierShell>{children}</SupplierShell>;
}

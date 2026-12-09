import { AuthFrame } from "@/components/brand/auth-frame";

/** Sign-in screens of the supplier portal (D-124). */
export default function SupplierAuthLayout({ children }: LayoutProps<"/">) {
  return (
    <AuthFrame portal="Supplier portal" audience="For the shop's suppliers.">
      {children}
    </AuthFrame>
  );
}

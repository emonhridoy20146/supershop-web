import { AuthFrame } from "@/components/brand/auth-frame";

/** Sign-in screens of the business portal (B2B-03). */
export default function BusinessAuthLayout({ children }: LayoutProps<"/">) {
  return (
    <AuthFrame portal="Business portal" audience="For the buyers of the shop's business customers.">
      {children}
    </AuthFrame>
  );
}

import { AuthFrame } from "@/components/brand/auth-frame";

/** Sign-in screens of the investor portal (FRN-05, D-222). */
export default function InvestorAuthLayout({ children }: LayoutProps<"/">) {
  return (
    <AuthFrame portal="Investor portal" audience="For the business's store investors.">
      {children}
    </AuthFrame>
  );
}

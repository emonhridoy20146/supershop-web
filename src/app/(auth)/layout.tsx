import { AuthFrame } from "@/components/brand/auth-frame";

/** Sign-in screens of the back office (docs/02-architecture.md §5). */
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <AuthFrame portal="Back office" audience="For the shop's staff only.">
      {children}
    </AuthFrame>
  );
}

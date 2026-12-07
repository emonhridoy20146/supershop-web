import { BusinessShell } from "@/features/business-portal/shell";

/** The business portal (B2B-03, D-173): companies' buyers, in their own frame. */
export default function BusinessLayout({ children }: LayoutProps<"/">) {
  return <BusinessShell>{children}</BusinessShell>;
}

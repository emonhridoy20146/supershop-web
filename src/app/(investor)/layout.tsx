import { InvestorShell } from "@/features/investors/portal";

/** The investor portal (FRN-05, D-222): its own frame, outside the back office. */
export default function InvestorLayout({ children }: LayoutProps<"/">) {
  return <InvestorShell>{children}</InvestorShell>;
}

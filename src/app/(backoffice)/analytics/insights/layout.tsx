import { InsightsNav } from "@/features/analytics/insights";

export default function InsightsLayout({ children }: LayoutProps<"/analytics/insights">) {
  return (
    <>
      <InsightsNav />
      {children}
    </>
  );
}

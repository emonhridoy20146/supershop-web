import { AnalyticsNav } from "@/features/analytics/nav";

export default function AnalyticsLayout({ children }: LayoutProps<"/analytics">) {
  return (
    <>
      <AnalyticsNav />
      {children}
    </>
  );
}

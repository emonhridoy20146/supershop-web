import { ScorecardsNav } from "@/features/analytics/scorecards-nav";

export default function ScorecardsLayout({ children }: LayoutProps<"/analytics/scorecards">) {
  return (
    <>
      <ScorecardsNav />
      {children}
    </>
  );
}

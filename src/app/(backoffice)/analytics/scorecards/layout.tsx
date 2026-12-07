import { ScorecardsNav } from "@/features/analytics/scorecards";

export default function ScorecardsLayout({ children }: LayoutProps<"/analytics/scorecards">) {
  return (
    <>
      <ScorecardsNav />
      {children}
    </>
  );
}

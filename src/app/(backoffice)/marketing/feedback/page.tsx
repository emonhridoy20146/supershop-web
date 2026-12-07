import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { FeedbackScreen } from "@/features/marketing/feedback";

export const metadata: Metadata = { title: "Feedback" };

export default function Page() {
  return (
    <RequirePermission anyOf={["feedback.view"]}>
      <FeedbackScreen />
    </RequirePermission>
  );
}

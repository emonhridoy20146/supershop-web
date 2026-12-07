import { redirect } from "next/navigation";

/** The scorecards open on the suppliers' tab. */
export default function Page() {
  redirect("/analytics/scorecards/suppliers");
}

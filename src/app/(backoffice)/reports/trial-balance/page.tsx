import { redirect } from "next/navigation";

/** Kept for old links and bookmarks: the report now runs on the server (4.8, D-105). */
export default function Page() {
  redirect("/reports/trial_balance");
}

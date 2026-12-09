import { redirect } from "next/navigation";

/** ADM-05: the owner's health alerts link here (D-230); the page lives with the settings. */
export default function Page() {
  redirect("/settings/system-health");
}

import { redirect } from "next/navigation";

/**
 * The "someone is viewing the system as you" notification (API 7.16, OPS-08) links here; your
 * sign-in, sessions and PIN are on your own account page.
 */
export default function Page() {
  redirect("/account#security");
}

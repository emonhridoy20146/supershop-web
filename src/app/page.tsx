import { redirect } from "next/navigation";

/** The storefront takes "/" in phase 5; until then it opens the back office (src/proxy.ts does the same). */
export default function Home() {
  redirect("/dashboard");
}

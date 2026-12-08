import { redirect } from "next/navigation";
import { INVESTORS } from "@/features/investors/nav";

export default function Page() {
  redirect(INVESTORS);
}

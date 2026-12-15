import { redirect } from "next/navigation";
import { INVESTORS } from "@/features/investors/routes";

export default function Page() {
  redirect(INVESTORS);
}

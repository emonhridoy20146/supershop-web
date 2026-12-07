import type { Metadata } from "next";
import { StoreMembership } from "@/features/store/membership";

export const metadata: Metadata = { title: "Membership" };

/** PUBLIC (MKT-01): the shop's membership levels, what each needs and what it gives. */
export default function Page() {
  return <StoreMembership />;
}

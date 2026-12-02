import type { Metadata } from "next";
import { StorePolicies } from "@/features/store/policies";

export const metadata: Metadata = { title: "Terms and shop details" };

/** PUBLIC (ONL-34): registrations and the published return, refund and delivery terms. */
export default function Page() {
  return <StorePolicies />;
}

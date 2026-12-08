import type { Metadata } from "next";
import { MyConsents } from "@/features/store/my-consents";

export const metadata: Metadata = { title: "Privacy and messages" };

export default function Page() {
  return <MyConsents />;
}

import type { Metadata } from "next";
import { MyAccount } from "@/features/store/my-account";

export const metadata: Metadata = { title: "My account" };

export default function Page() {
  return <MyAccount />;
}

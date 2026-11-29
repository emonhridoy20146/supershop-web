import type { Metadata } from "next";
import { AccountPage } from "@/features/account/account-page";

export const metadata: Metadata = { title: "My account" };

export default function Page() {
  return <AccountPage />;
}

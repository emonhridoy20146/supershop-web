import type { Metadata } from "next";
import { AuthenticatorSetupPage } from "@/features/auth/authenticator-setup-page";

export const metadata: Metadata = { title: "Set up the authenticator app" };

export default function Page() {
  return <AuthenticatorSetupPage />;
}

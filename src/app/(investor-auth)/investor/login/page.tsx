import type { Metadata } from "next";
import { LoginForm } from "@/features/auth/login-form";

export const metadata: Metadata = { title: "Investor sign in" };

export default function InvestorLoginPage() {
  return <LoginForm audience="investor" />;
}

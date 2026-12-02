import type { Metadata } from "next";
import { LoginForm } from "@/features/auth/login-form";

export const metadata: Metadata = { title: "Supplier sign in" };

export default function SupplierLoginPage() {
  return <LoginForm audience="supplier" />;
}

import type { Metadata } from "next";
import { CustomerSignIn } from "@/features/store/sign-in";

export const metadata: Metadata = { title: "Sign in to shop" };

/** PUBLIC (06 §3): customers sign in with a code sent by SMS (AUTH-04). */
export default function Page() {
  return (
    <div className="mx-auto w-full max-w-sm rounded-xl border bg-card p-6 text-card-foreground">
      <CustomerSignIn />
    </div>
  );
}

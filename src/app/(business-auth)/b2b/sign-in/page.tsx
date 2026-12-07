import type { Metadata } from "next";
import { CustomerSignIn } from "@/features/store/sign-in";

export const metadata: Metadata = { title: "Sign in to the business portal" };

/** PUBLIC (06 §3): a company's buyer signs in with a code sent to their registered mobile. */
export default function Page() {
  return (
    <CustomerSignIn
      wording={{
        home: "/b2b",
        title: "Sign in to the business portal",
        intro: "We send a code by SMS to the mobile number your company registered with the shop.",
        askName: false,
      }}
    />
  );
}

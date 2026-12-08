import type { Metadata } from "next";
import { BanglaQrSetup } from "@/features/online-payments/bangla-qr-setup";

export const metadata: Metadata = { title: "Bangla QR outlets" };

/** PAY-11: each outlet's Bangla QR account, as the acquirer needs it. */
export default function Page() {
  return <BanglaQrSetup />;
}

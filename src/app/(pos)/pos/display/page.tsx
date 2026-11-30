import type { Metadata } from "next";
import { Suspense } from "react";
import { PosDisplayPage } from "@/features/pos/pos-page";

export const metadata: Metadata = { title: "Customer display" };

export default function Page() {
  return (
    <Suspense fallback={null}>
      <PosDisplayPage />
    </Suspense>
  );
}

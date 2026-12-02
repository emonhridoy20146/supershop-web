"use client";

import type { ReceiptDto } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { Printer, ReceiptText } from "lucide-react";
import { useState } from "react";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import { api, ApiError } from "@/lib/api";
import { PrintReceipt, ReceiptPaper } from "./receipt";

/** A customer's receipt opened from its link (POS-08): read-only, printable. */
export function PublicReceipt({ token }: { token: string }) {
  const [printing, setPrinting] = useState(false);
  const receipt = useQuery({
    queryKey: ["public-receipt", token],
    queryFn: () => api.get<ReceiptDto>(`/public/receipts/${token}`, { branchId: null }),
    retry: (count, error) => !(error instanceof ApiError && error.status === 404) && count < 2,
  });
  return (
    <main className="flex min-h-dvh flex-col items-center gap-4 bg-muted/40 px-4 py-8">
      {receipt.isPending ? (
        <div className="w-full max-w-sm">
          <PageSkeleton />
        </div>
      ) : receipt.isError ? (
        receipt.error instanceof ApiError && receipt.error.status === 404 ? (
          <EmptyState
            icon={ReceiptText}
            as="h1"
            title="This receipt link does not open"
            description="It may have lapsed or been withdrawn. Ask the shop for a printed copy."
          />
        ) : (
          <ErrorState error={receipt.error} onRetry={() => void receipt.refetch()} />
        )
      ) : (
        <>
          <ReceiptPaper receipt={receipt.data} className="max-w-full shadow-sm" />
          <Button
            variant="outline"
            onClick={() => {
              setPrinting(true);
              window.addEventListener("afterprint", () => setPrinting(false), { once: true });
              window.requestAnimationFrame(() => window.print());
            }}
          >
            <Printer aria-hidden />
            Print or save as PDF
          </Button>
          {printing ? <PrintReceipt receipt={receipt.data} width="80" /> : null}
        </>
      )}
    </main>
  );
}

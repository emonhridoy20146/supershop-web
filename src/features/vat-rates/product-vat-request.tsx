"use client";

import Link from "next/link";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { usePendingVatRequest } from "./api";
import { RequestVatChangeDialog } from "./request-actions";
import { outcomeText, toText, VAT_RATE_CHANGES } from "./vat-rate-model";

/**
 * On the product form while VAT changes need approval: the waiting request, or the button that
 * asks for one (AUTH-16, D-189).
 */
export function ProductVatRequest({
  product,
}: {
  product: { id: string; name: string; vatRateBp: number; vatExempt: boolean };
}) {
  const { can } = useSession();
  const pending = usePendingVatRequest(product.id);
  const [asking, setAsking] = useState(false);
  if (pending.data)
    return (
      <Alert tone="warning" title={`A change to ${toText(pending.data)} waits for approval`}>
        {outcomeText(pending.data)}.{" "}
        <Link href={`${VAT_RATE_CHANGES}/${pending.data.id}`} className="underline">
          Open the request
        </Link>
      </Alert>
    );
  if (!can("product.update")) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3">
      <p className="text-sm text-muted-foreground">
        The rate and exemption change through a request a VAT officer and a finance head approve.
      </p>
      <Button
        type="button"
        variant="outline"
        onClick={() => setAsking(true)}
        disabled={pending.isPending}
      >
        Request VAT change
      </Button>
      {asking ? <RequestVatChangeDialog product={product} open onOpenChange={setAsking} /> : null}
    </div>
  );
}

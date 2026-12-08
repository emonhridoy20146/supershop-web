"use client";

import { paisa, type CreditRepaymentPageDto } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, UserRound } from "lucide-react";
import Link from "next/link";
import { Money } from "@/components/money";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { isLive } from "@/features/credit/auto-debit-model";
import { RepayPanel } from "@/features/credit/repay-panel";
import { useCustomerGate } from "@/features/schedules/customer";
import { api } from "@/lib/api";

const HOME = "/my-account";
export const MY_DUES = "/my-account/dues";
const duesKey = ["store", "credit"] as const;
const APP_ENDPOINTS = {
  page: "/store/credit",
  pay: "/store/credit/pay",
  claim: "/store/credit/transfer-claims",
  autoDebit: "/store/credit/auto-debit",
} as const;

/** The account page's card: what is owed on credit, shown only to credit customers. */
export function DuesLink() {
  const dues = useQuery({
    queryKey: duesKey,
    queryFn: () => api.get<CreditRepaymentPageDto>(APP_ENDPOINTS.page, { branchId: null }),
  });
  const data = dues.data;
  // Nothing owed and nothing sent: not a credit customer's concern here.
  if (
    !data ||
    (data.balancePaisa <= 0 &&
      data.attempts.length === 0 &&
      data.claims.length === 0 &&
      !isLive(data.autoDebit.mandate))
  )
    return null;
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col gap-1">
          <CardTitle className="text-base">Credit dues</CardTitle>
          <CardDescription>
            {data.balancePaisa > 0 ? (
              <>
                You owe <Money value={paisa(data.balancePaisa)} className="font-medium" />
              </>
            ) : (
              "Nothing owed. Thank you."
            )}
          </CardDescription>
        </div>
        <Button asChild variant={data.balancePaisa > 0 ? "default" : "outline"} size="sm">
          <Link href={MY_DUES}>
            {data.balancePaisa > 0 ? "Pay dues" : "Your payments"}
            <ChevronRight aria-hidden />
          </Link>
        </Button>
      </CardHeader>
    </Card>
  );
}

/** CRD-19 (D-201): a signed-in credit customer pays their dues from the app. */
export function MyDues() {
  const gate = useCustomerGate(MY_DUES);
  if (gate.loading) return <PageSkeleton rows={4} />;
  if (gate.me.isError)
    return <ErrorState error={gate.me.error} onRetry={() => void gate.me.refetch()} />;
  if (!gate.customer)
    return (
      <EmptyState
        icon={UserRound}
        title="This page is for customers"
        description="You are signed in as staff. Customer payments are taken in the back office."
        action={
          <Button asChild>
            <Link href="/credit">Open credit accounts</Link>
          </Button>
        }
      />
    );
  return (
    <div className="flex flex-col gap-4">
      <Link href={HOME} className="text-sm text-muted-foreground hover:underline">
        My account
      </Link>
      <RepayPanel endpoints={APP_ENDPOINTS} queryKey={duesKey} slips headingLevel="h1" />
    </div>
  );
}

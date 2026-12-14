"use client";

import { paisa, type PayslipDto } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { Banknote } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";
import { Money } from "@/components/money";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { useSession } from "@/features/auth/session";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { hrKeys } from "./api";
import { periodLabel } from "./payroll-model";

/** The payslip itself comes with the payroll screens, loaded when one is opened (05 §11). */
const PayslipDialog = dynamic(async () => (await import("./payroll")).PayslipDialog);

/**
 * Payslips of one person: their own (`mine`, self-service, approved runs only) or an employee's
 * for those who see payroll.
 */
export function PayslipList({ employeeId, mine = false }: { employeeId?: string; mine?: boolean }) {
  const { me } = useSession();
  const [open, setOpen] = useState<PayslipDto | null>(null);
  const payslips = useQuery({
    queryKey: hrKeys.list("payslips", { employeeId: employeeId ?? "", mine }),
    queryFn: () =>
      api.list<PayslipDto>("/payslips", {
        query: {
          ...(mine ? { mine: "true" } : { employeeId: employeeId ?? "" }),
          pageSize: 24,
          sort: "-period",
        },
      }),
  });
  if (payslips.isPending) return <PageSkeleton rows={2} />;
  if (payslips.isError)
    return <ErrorState error={payslips.error} onRetry={() => void payslips.refetch()} />;
  if (payslips.data.data.length === 0)
    return (
      <EmptyState
        icon={Banknote}
        title="No payslips yet"
        description={
          mine ? "Your payslip appears here once the month's payroll is approved." : "None yet."
        }
      />
    );
  return (
    <>
      <ul className="flex flex-col gap-2" aria-label={mine ? "My payslips" : "Payslips"}>
        {payslips.data.data.map((payslip) => (
          <li key={payslip.id}>
            <button
              type="button"
              onClick={() => setOpen(payslip)}
              className="flex w-full items-center justify-between gap-3 rounded-xl border bg-card p-3 text-left text-sm hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
            >
              <span className="flex flex-col">
                <span className="font-medium">{periodLabel(payslip.period)}</span>
                <span className="text-muted-foreground">
                  {payslip.paidAt ? `Paid ${formatDate(payslip.paidAt)}` : "Not paid yet"}
                </span>
              </span>
              <Money value={paisa(payslip.netPaisa)} className="font-semibold" />
            </button>
          </li>
        ))}
      </ul>
      <Dialog open={open !== null} onOpenChange={(value) => (value ? null : setOpen(null))}>
        <DialogContent className="md:max-w-3xl">
          {open ? (
            <PayslipDialog payslip={open} businessName={me.business.name} canAdjust={false} />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

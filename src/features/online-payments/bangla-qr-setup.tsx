"use client";

import type { BanglaQrOutletDto } from "@supershop/shared";
import { CircleAlert, CircleCheck, QrCode } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useSession } from "@/features/auth/session";
import { useBanglaQrSetup } from "./api";

const RULES_PAYMENTS = "/settings/rules#rules-payments";

function Problems({ outlet }: { outlet: BanglaQrOutletDto }) {
  if (outlet.problems.length === 0)
    return (
      <span className="flex items-center gap-1.5 text-sm text-success-strong">
        <CircleCheck aria-hidden className="size-4" />
        Ready
      </span>
    );
  return (
    <ul className="flex flex-col gap-1 text-sm text-destructive-strong">
      {outlet.problems.map((problem) => (
        <li key={problem} className="flex items-start gap-1.5">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {problem}
        </li>
      ))}
    </ul>
  );
}

function Account({ outlet }: { outlet: BanglaQrOutletDto }) {
  if (!outlet.merchant) return <span className="text-muted-foreground">No account</span>;
  return (
    <span className="flex flex-col gap-0.5">
      <span>{outlet.merchant.merchantName}</span>
      <span className="font-mono text-xs text-muted-foreground">
        {outlet.merchant.merchantId}
        {outlet.merchant.subMerchantId ? ` / ${outlet.merchant.subMerchantId}` : ""}
      </span>
    </span>
  );
}

function Kind({ outlet }: { outlet: BanglaQrOutletDto }) {
  return (
    <span className="flex flex-wrap gap-1">
      <Badge tone={outlet.ownAccount ? "primary" : "neutral"}>
        {outlet.ownAccount ? "Own account" : "Business account"}
      </Badge>
      <Badge tone={outlet.dynamicQr ? "success" : "neutral"}>
        {outlet.dynamicQr ? "Dynamic QR" : "Static picture"}
      </Badge>
    </span>
  );
}

/**
 * PAY-11 (D-203): what the acquirer needs to see for each outlet — the merchant account in force,
 * its sub-merchant (outlet) id, and the problems it would refuse — and where the takings land.
 */
export function BanglaQrSetup() {
  const { can } = useSession();
  const query = useBanglaQrSetup();
  const header = (
    <PageHeader
      title="Bangla QR outlets"
      description="Each branch's Bangla QR merchant account as the acquirer sees it. Under one shared merchant id every outlet needs its own sub-merchant id, so the acquirer can say which outlet each payment is for."
    />
  );
  if (!query.data)
    return (
      <>
        {header}
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  const { settlementAccount, outlets } = query.data;
  const troubled = outlets.filter((outlet) => outlet.problems.length > 0).length;
  const canEdit = can("settings.update");
  return (
    <>
      {header}
      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Central settlement account</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 text-sm">
            <p>
              {settlementAccount
                ? `The acquirer pays every outlet's takings into ${settlementAccount.name}. Bangla QR settlements post there.`
                : "Not set: each Bangla QR settlement names the bank account it landed in."}
            </p>
            {canEdit ? (
              <Link href={RULES_PAYMENTS} className="self-start underline">
                Change it in the payment rules
              </Link>
            ) : null}
          </CardContent>
        </Card>
        {troubled > 0 ? (
          <Alert tone="destructive" title={`${troubled} outlet${troubled === 1 ? "" : "s"} to fix`}>
            The acquirer would refuse these accounts. Set each branch&apos;s sub-merchant id in the
            payment rules for that branch.
          </Alert>
        ) : null}
        {outlets.length === 0 ? (
          <EmptyState
            icon={QrCode}
            title="No outlets"
            description="Add a branch, then set its Bangla QR account in the payment rules."
          />
        ) : (
          <>
            <ul className="flex flex-col gap-2 md:hidden" aria-label="Outlets">
              {outlets.map((outlet) => (
                <li key={outlet.branch.id} className="flex flex-col gap-2 rounded-lg border p-3">
                  <span className="font-medium">
                    {outlet.branch.code} · {outlet.branch.name}
                  </span>
                  <Account outlet={outlet} />
                  <Kind outlet={outlet} />
                  <Problems outlet={outlet} />
                </li>
              ))}
            </ul>
            <div className="hidden rounded-lg border md:block">
              <Table>
                <caption className="sr-only">Outlets</caption>
                <TableHeader>
                  <TableRow>
                    <TableHead>Branch</TableHead>
                    <TableHead>Merchant account / outlet</TableHead>
                    <TableHead>Set-up</TableHead>
                    <TableHead>Acquirer check</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {outlets.map((outlet) => (
                    <TableRow key={outlet.branch.id}>
                      <TableCell>
                        {outlet.branch.code} · {outlet.branch.name}
                      </TableCell>
                      <TableCell>
                        <Account outlet={outlet} />
                      </TableCell>
                      <TableCell>
                        <Kind outlet={outlet} />
                      </TableCell>
                      <TableCell>
                        <Problems outlet={outlet} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </div>
    </>
  );
}

"use client";

import type { FiscalStampDto } from "@supershop/shared";
import Link from "next/link";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { useSession } from "@/features/auth/session";
import { formatDateTime } from "@/lib/format";
import { FISCAL_RECEIPTS, stampView } from "./fiscal-model";

/** VAT-18 (D-187): the fiscal stamp of a sale, return or void, wherever it is shown. */

/** The fiscal receipts of one document, found by its number. */
export function fiscalReceiptsOf(docNo: string, docType: "sale" | "return" | "void"): string {
  return `${FISCAL_RECEIPTS}?docType=${docType}&q=${encodeURIComponent(docNo)}`;
}

/** One line for a details list: the approval code, or where it stands. */
export function FiscalStampValue({
  stamp,
  docNo,
  docType,
  compact = false,
}: {
  stamp: FiscalStampDto;
  docNo: string;
  docType: "sale" | "return" | "void";
  /** Only the code, for a one-line fact. */
  compact?: boolean;
}) {
  const { can } = useSession();
  const view = stampView(stamp);
  if (!view) return null;
  const body =
    stamp.status === "signed" && compact ? (
      <span className="font-mono break-all">{stamp.approvalCode ?? "—"}</span>
    ) : stamp.status === "signed" ? (
      <span className="flex flex-col items-end">
        <span className="font-mono break-all">{stamp.approvalCode ?? "—"}</span>
        <span className="text-xs text-muted-foreground">
          {[stamp.deviceRef, stamp.signedAt ? formatDateTime(stamp.signedAt) : null]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </span>
    ) : (
      <Badge tone={view.tone}>{view.title}</Badge>
    );
  return can("vat.view") ? (
    <Link
      href={fiscalReceiptsOf(docNo, docType)}
      aria-label={`${view.title}, open the fiscal receipt`}
      className="hover:underline"
    >
      {body}
    </Link>
  ) : (
    body
  );
}

/** A notice when the document is not fiscalised yet; nothing once it is signed. */
export function FiscalStampNotice({
  stamp,
  docNo,
  docType,
}: {
  stamp: FiscalStampDto | null | undefined;
  docNo: string;
  docType: "sale" | "return" | "void";
}) {
  const { can } = useSession();
  const view = stampView(stamp);
  if (!view || stamp?.status === "signed") return null;
  return (
    <Alert tone={view.tone === "destructive" ? "destructive" : "warning"} title={view.title}>
      {view.detail}{" "}
      {can("vat.view") ? (
        <Link href={fiscalReceiptsOf(docNo, docType)} className="underline">
          Open the fiscal receipt
        </Link>
      ) : null}
    </Alert>
  );
}

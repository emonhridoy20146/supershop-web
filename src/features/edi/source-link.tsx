"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useSession } from "@/features/auth/session";
import { useEdiSourceMessage } from "./api";
import { messageHref } from "./model";

/** "By EDI · ASN-…" linking the message a document came in, when it came by EDI. */
export function EdiSourceLink({
  entityId,
  query,
  fallback = null,
}: {
  entityId: string;
  query: Record<string, string>;
  fallback?: ReactNode;
}) {
  const { can } = useSession();
  const source = useEdiSourceMessage(entityId, query, can("supplier.edi.view"));
  if (!source.data) return fallback;
  return (
    <Link href={messageHref(source.data.id)} className="hover:underline">
      By EDI ·{" "}
      <span className="font-mono">{source.data.partnerDocumentNo ?? source.data.controlRef}</span>
    </Link>
  );
}

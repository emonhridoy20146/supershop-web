"use client";

import type { LegalHoldDto, LegalHoldSubject } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { useSession } from "@/features/auth/session";
import { api } from "@/lib/api";
import { LEGAL_HOLDS_PATH } from "./hold-link";

/**
 * "Legal hold" beside a record's status while a hold names it (VAT-21), linking the hold. Holds on
 * the whole business or a branch are on the legal holds list, not here.
 */
export function LegalHoldBadge({
  subjectType,
  subjectId,
}: {
  subjectType: Exclude<LegalHoldSubject, "business">;
  subjectId: string;
}) {
  const { can } = useSession();
  const holds = useQuery({
    queryKey: ["legal-holds", "on", subjectType, subjectId],
    queryFn: () =>
      api.list<LegalHoldDto>("/legal-holds", {
        query: { subjectType, subjectId, status: "active", pageSize: 1 },
        branchId: null,
      }),
    enabled: can("legal_hold.view"),
  });
  const first = holds.data?.data[0];
  if (!first) return null;
  const count = holds.data?.meta.total ?? 1;
  return (
    <Link href={`${LEGAL_HOLDS_PATH}/${first.id}`} className="rounded-md focus-visible:outline-2">
      <Badge tone="warning">{count > 1 ? `${count} legal holds` : "Legal hold"}</Badge>
    </Link>
  );
}

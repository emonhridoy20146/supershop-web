"use client";

import {
  paisa,
  type FunderReconciliationDto,
  type FunderReconciliationRowDto,
} from "@supershop/shared";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { Scale } from "lucide-react";
import { useState } from "react";
import { Field } from "@/components/form/field";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useSession } from "@/features/auth/session";
import { SelectControl } from "@/features/settings/form-controls";
import { api } from "@/lib/api";
import { FUNDER_CLAIM_SOURCE_LABELS, reconciliationText } from "./claim-model";
import { funderClaimKeys } from "./claims";

/**
 * PRC-19 (D-192): per funder at a branch — accrued and not yet claimed, claimed, paid, written off
 * and outstanding — squared against the funder receivable account.
 */
export function FunderReconciliation() {
  const { me, activeBranch } = useSession();
  const [branchId, setBranchId] = useState(activeBranch?.id ?? me.branches[0]?.id ?? "");
  const report = useQuery({
    queryKey: funderClaimKeys.reconciliation(branchId),
    queryFn: () =>
      api.get<FunderReconciliationDto>("/funder-claims/reconciliation", {
        query: { branchId },
      }),
    enabled: branchId !== "",
  });
  return (
    <>
      <PageHeader
        title="Funder reconciliation"
        description="What each funder owes the branch: shares not yet claimed, and claims not yet paid, against the funder receivable account."
      />
      <div className="mb-4 max-w-xs">
        <Field id="recon-branch" label="Branch">
          <SelectControl
            id="recon-branch"
            value={branchId}
            onChange={setBranchId}
            placeholder="Choose the branch"
            options={me.branches.map((branch) => ({
              value: branch.id,
              label: `${branch.code} · ${branch.name}`,
            }))}
          />
        </Field>
      </div>
      <ReconciliationBody report={report} />
    </>
  );
}

function ReconciliationBody({ report }: { report: UseQueryResult<FunderReconciliationDto> }) {
  if (report.isPending) return <PageSkeleton rows={4} />;
  if (report.isError)
    return <ErrorState error={report.error} onRetry={() => void report.refetch()} />;
  const data = report.data;
  const squares = data.differencePaisa === 0;
  return (
    <div className="flex flex-col gap-4">
      <Alert
        tone={squares ? "success" : "warning"}
        title={squares ? "The account squares" : "The account does not square"}
      >
        {reconciliationText(data)}
      </Alert>
      {data.rows.length === 0 ? (
        <EmptyState
          icon={Scale}
          title="No funded promotions here yet"
          description="When a bank, wallet, supplier or brand pays a share of a promotion at this branch, what they owe shows here."
        />
      ) : (
        <Table aria-label="Funders">
          <TableHeader>
            <TableRow>
              <TableHead>Funder</TableHead>
              <TableHead className="text-right">Not yet claimed</TableHead>
              <TableHead className="text-right">Claimed</TableHead>
              <TableHead className="text-right">Received</TableHead>
              <TableHead className="text-right">Written off</TableHead>
              <TableHead className="text-right">Outstanding</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.rows.map((row) => (
              <TableRow key={`${row.source}:${row.funder.id}`}>
                <TableCell>
                  <span className="flex flex-col">
                    <span>{row.funder.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {FUNDER_CLAIM_SOURCE_LABELS[row.source]}
                    </span>
                  </span>
                </TableCell>
                {MONEY_COLUMNS.map((key) => (
                  <TableCell key={key} className="text-right">
                    <Money value={paisa(row[key])} />
                  </TableCell>
                ))}
              </TableRow>
            ))}
            <TableRow>
              <TableCell colSpan={MONEY_COLUMNS.length} className="font-medium">
                Funder receivable account
              </TableCell>
              <TableCell className="text-right font-medium">
                <Money value={paisa(data.ledgerPaisa)} />
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      )}
    </div>
  );
}

const MONEY_COLUMNS = [
  "unclaimedPaisa",
  "claimedPaisa",
  "receivedPaisa",
  "writtenOffPaisa",
  "outstandingPaisa",
] as const satisfies readonly (keyof FunderReconciliationRowDto)[];

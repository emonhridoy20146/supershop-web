"use client";

import { type OrderProblemDto } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Money } from "@/components/money";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { problemValue, remedyLabel } from "./problems-model";
import { kindsText, ORDER_PROBLEMS, problemKeys, ProblemStatus } from "./problem-parts";

const ORDER_PROBLEMS_SHOWN = 10;

/** The order page's card: this order's problem reports, when there are any. */
export function OrderProblemsCard({ orderId }: { orderId: string }) {
  const problems = useQuery({
    queryKey: problemKeys.ofOrder(orderId),
    queryFn: () =>
      api.list<OrderProblemDto>("/order-problems", {
        query: { orderId, pageSize: ORDER_PROBLEMS_SHOWN },
      }),
  });
  if (problems.isPending) return <PageSkeleton rows={1} />;
  if (problems.isError)
    return <ErrorState error={problems.error} onRetry={() => void problems.refetch()} />;
  if (problems.data.data.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Problems reported</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col gap-2" aria-label="Problems reported">
          {problems.data.data.map((problem) => (
            <li key={problem.id}>
              <Link
                href={`${ORDER_PROBLEMS}/${problem.id}`}
                className="flex flex-wrap items-start justify-between gap-2 rounded-lg border p-3 text-sm hover:bg-muted/50"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="font-medium">{kindsText(problem)}</span>
                  <span className="text-xs text-muted-foreground">
                    {formatDateTime(problem.reportedAt)} · asks:{" "}
                    {remedyLabel(problem.requestedRemedy).toLowerCase()}
                  </span>
                </span>
                <span className="flex flex-col items-end gap-1">
                  <Money value={problemValue(problem.lines)} />
                  <ProblemStatus problem={problem} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

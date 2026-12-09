"use client";

import { ORDER_PROBLEM_KIND_LABELS, type OrderProblemDto } from "@supershop/shared";
import { Badge } from "@/components/ui/badge";
import { PROBLEM_STATUS_TONES, STAFF_PROBLEM_STATUS_LABELS } from "./problems-model";

export const ORDER_PROBLEMS = "/online-orders/problems";

export const problemKeys = {
  all: ["order-problems"] as const,
  one: (id: string) => ["order-problems", id] as const,
  ofOrder: (orderId: string) => ["order-problems", "order", orderId] as const,
};

export function ProblemStatus({ problem }: { problem: Pick<OrderProblemDto, "status"> }) {
  return (
    <Badge tone={PROBLEM_STATUS_TONES[problem.status]}>
      {STAFF_PROBLEM_STATUS_LABELS[problem.status]}
    </Badge>
  );
}

/** "Damaged or leaking, Missing from the bag": what was wrong, once per kind. */
export function kindsText(problem: Pick<OrderProblemDto, "lines">): string {
  return [...new Set(problem.lines.map((line) => ORDER_PROBLEM_KIND_LABELS[line.kind]))].join(", ");
}

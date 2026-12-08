"use client";

import {
  formatQty,
  milliQty,
  ORDER_PROBLEM_KIND_LABELS,
  ORDER_PROBLEM_REMEDIES,
  ORDER_PROBLEM_STATUSES,
  paisa,
  type OrderProblemDto,
  type OrderProblemRemedy,
  type ResolveOrderProblemBody,
  type StoreSlotDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Ban, BadgeCheck, MessageSquareWarning, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { Choices } from "@/components/form/choices";
import { describedBy, Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { errorMessage, fieldErrorsOf } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { blockedProblems, slotKey, slotsByDay } from "@/features/store/checkout";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { orderKeys, useOrder } from "./api";
import {
  approveBody,
  approvedLines,
  approveProblems,
  decidedQty,
  emptyApprove,
  problemValue,
  PROBLEM_STATUS_TONES,
  REFUND_STATE_TONES,
  refundStateLabel,
  rejectBody,
  rejectProblem,
  REMEDY_NOTES,
  remedyLabel,
  STAFF_PROBLEM_STATUS_LABELS,
  type ApproveForm,
} from "./problems-model";

/**
 * ONL-24 (D-207): customers' reports of a problem with a delivered order. Staff look at the
 * photos and the lines, then approve (store credit, refund or a replacement order) or reject.
 */

export const ORDER_PROBLEMS = "/online-orders/problems";
const NOTE_MAX = 500;
const ORDER_PROBLEMS_SHOWN = 10;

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
function kindsText(problem: Pick<OrderProblemDto, "lines">): string {
  return [...new Set(problem.lines.map((line) => ORDER_PROBLEM_KIND_LABELS[line.kind]))].join(", ");
}

const columns: ColumnDef<OrderProblemDto>[] = [
  {
    id: "order",
    header: "Order",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <Link
          href={`${ORDER_PROBLEMS}/${row.original.id}`}
          className="font-medium whitespace-nowrap hover:underline"
        >
          {row.original.order.number}
        </Link>
        <span className="text-xs text-muted-foreground">{row.original.customer.name}</span>
      </span>
    ),
    meta: { label: "Order", csv: (row) => row.order.number },
  },
  {
    id: "what",
    header: "What was wrong",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span>{kindsText(row.original)}</span>
        <span className="text-xs text-muted-foreground">
          {row.original.lines.length} line{row.original.lines.length === 1 ? "" : "s"}
          {row.original.photos.length > 0
            ? ` · ${row.original.photos.length} photo${row.original.photos.length === 1 ? "" : "s"}`
            : ""}
          {row.original.fresh ? " · fresh goods" : ""}
        </span>
      </span>
    ),
    meta: { label: "What was wrong", csv: (row) => kindsText(row) },
  },
  {
    id: "remedy",
    header: "Remedy",
    cell: ({ row }) => remedyLabel(row.original.remedy ?? row.original.requestedRemedy),
    meta: { label: "Remedy", csv: (row) => remedyLabel(row.remedy ?? row.requestedRemedy) },
  },
  {
    id: "value",
    header: "Value",
    cell: ({ row }) => <Money value={problemValue(row.original.lines)} />,
    meta: { label: "Value", align: "right", csv: (row) => problemValue(row.lines) },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <ProblemStatus problem={row.original} />,
    meta: { label: "Status", csv: (row) => STAFF_PROBLEM_STATUS_LABELS[row.status] },
  },
  {
    id: "branch",
    header: "Branch",
    cell: ({ row }) => row.original.branch.name,
    meta: { label: "Branch", lowPriority: true, csv: (row) => row.branch.name },
  },
  {
    id: "reportedAt",
    header: "Reported",
    cell: ({ row }) => formatDateTime(row.original.reportedAt),
    meta: {
      label: "Reported",
      lowPriority: true,
      sortField: "reportedAt",
      csv: (row) => row.reportedAt,
    },
  },
];

export function OrderProblems() {
  const router = useRouter();
  const screen = useListScreen<OrderProblemDto>({
    screen: "orders.problems",
    path: "/order-problems",
    queryKey: (query) => [...problemKeys.all, "list", query],
    sort: "-reportedAt",
    filters: { status: "open" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Problem reports"
        description="Customers' reports of damaged, missing or wrong items in delivered orders. Look at the photos, then approve or reject each one."
        breadcrumbs={[{ label: "Online orders", href: "/online-orders" }, { label: "Problems" }]}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(row) => row.id}
        onOpen={(row) => router.push(`${ORDER_PROBLEMS}/${row.id}`)}
        caption="Problem reports"
        exportName="order-problems"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status || "any",
                options: [
                  { value: "any", label: "Every status" },
                  ...ORDER_PROBLEM_STATUSES.map((status) => ({
                    value: status,
                    label: STAFF_PROBLEM_STATUS_LABELS[status],
                  })),
                ],
                onChange: (value) => update({ status: value === "any" ? "" : value }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(row) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">
                {row.order.number} · {row.customer.name}
              </span>
              <ProblemStatus problem={row} />
            </div>
            <span className="text-sm">{kindsText(row)}</span>
            <span className="text-sm text-muted-foreground">
              Asks: {remedyLabel(row.requestedRemedy).toLowerCase()} ·{" "}
              <Money value={problemValue(row.lines)} /> · {formatDateTime(row.reportedAt)}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={MessageSquareWarning}
            title={screen.filtered ? "No report matches" : "No problem reports"}
            description={
              screen.filtered
                ? "Try another status."
                : "Customers report a problem from their delivered order in the shop or the app."
            }
          />
        }
      />
    </>
  );
}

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

function useResolve(problem: OrderProblemDto, onDone: (answer: OrderProblemDto) => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ResolveOrderProblemBody) =>
      api.post<OrderProblemDto>(`/order-problems/${problem.id}/resolve`, body),
    onSuccess: async (answer) => {
      queryClient.setQueryData(problemKeys.one(problem.id), answer);
      await Promise.all(
        [problemKeys.all, orderKeys.one(problem.order.id), ["sale-returns"]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      );
      onDone(answer);
    },
  });
}

/** A replacement for a delivered order goes in a slot when the branch delivers by slots. */
function ReplacementSlot({
  problem,
  value,
  onChange,
}: {
  problem: OrderProblemDto;
  value: string;
  onChange: (slot: string) => void;
}) {
  const order = useOrder(problem.order.id);
  const delivery = order.data?.fulfilment === "delivery";
  const slots = useQuery({
    queryKey: ["store", "slots", problem.branch.id],
    queryFn: () =>
      api.get<StoreSlotDto[]>("/store/slots", {
        branchId: null,
        query: { branchId: problem.branch.id },
      }),
    enabled: delivery,
  });
  if (!delivery) return null;
  const days = slotsByDay(slots.data ?? []);
  return (
    <Field
      id="op-slot"
      label="Deliver the replacement"
      hint={slots.isError ? "The slots could not be loaded; it goes as soon as ready." : undefined}
    >
      <SelectControl
        id="op-slot"
        value={value}
        onChange={onChange}
        placeholder="As soon as ready"
        noneLabel="As soon as ready"
        options={days.flatMap((day) =>
          day.slots.map((slot) => ({
            value: slotKey(slot),
            label: `${formatDate(day.date)}, ${slot.startTime}–${slot.endTime} (${slot.remaining} left)`,
          })),
        )}
      />
    </Field>
  );
}

function ApproveDialog({ problem, onClose }: { problem: OrderProblemDto; onClose: () => void }) {
  const [form, setForm] = useState<ApproveForm>(() => emptyApprove(problem));
  const [tried, setTried] = useState(false);
  const resolve = useResolve(problem, (answer) => {
    toast.success(
      answer.replacementOrder
        ? `Approved. Replacement order ${answer.replacementOrder.number} is placed.`
        : `Approved. ${refundStateLabel(answer.refund.state)}.`,
    );
    onClose();
  });
  const problems = approveProblems(form, problem);
  const shown = (key: string) => (tried ? problems[key] : undefined);
  const set = (patch: Partial<ApproveForm>) => setForm((current) => ({ ...current, ...patch }));
  const refused = blockedProblems(resolve.error);
  const failure = resolve.error
    ? (Object.values(fieldErrorsOf(resolve.error))[0] ?? errorMessage(resolve.error))
    : null;
  const lines = approvedLines(form, problem);
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent className="sm:max-w-xl">
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            setTried(true);
            if (Object.keys(problems).length > 0) return;
            resolve.mutate(approveBody(form, problem));
          }}
        >
          <DialogHeader>
            <DialogTitle>Approve the report on {problem.order.number}</DialogTitle>
            <DialogDescription>
              The approved units come back through a return without going back on the shelf. Give
              fewer units if the photos show less.
            </DialogDescription>
          </DialogHeader>
          <Choices<OrderProblemRemedy>
            name="op-remedy"
            legend="What the customer gets"
            value={form.remedy}
            options={ORDER_PROBLEM_REMEDIES.map((remedy) => ({
              value: remedy,
              label:
                remedy === problem.requestedRemedy
                  ? `${remedyLabel(remedy)} (asked for)`
                  : remedyLabel(remedy),
              note: REMEDY_NOTES[remedy],
            }))}
            onChange={(remedy) => set({ remedy })}
          />
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-2 text-sm font-medium">Units to approve</legend>
            {problem.lines.map((line) => (
              <Field
                key={line.itemId}
                id={`op-qty-${line.itemId}`}
                label={line.variant.name}
                hint={`${ORDER_PROBLEM_KIND_LABELS[line.kind]} · reported ${formatQty(milliQty(line.qtyMilli))}`}
                error={shown(`qty.${line.itemId}`)}
              >
                <Input
                  {...describedBy(`op-qty-${line.itemId}`, shown(`qty.${line.itemId}`))}
                  inputMode="decimal"
                  className="max-w-32"
                  value={form.qty[line.itemId] ?? ""}
                  onChange={(event) =>
                    set({ qty: { ...form.qty, [line.itemId]: event.target.value } })
                  }
                />
              </Field>
            ))}
          </fieldset>
          {form.remedy === "replacement" ? (
            <ReplacementSlot
              problem={problem}
              value={form.slot}
              onChange={(slot) => set({ slot })}
            />
          ) : null}
          <p className="text-sm">
            Value at the bill&apos;s prices:{" "}
            <Money value={problemValue(lines)} className="font-medium" />
            <span className="block text-xs text-muted-foreground">
              Offers on the bill are taken off in the return.
            </span>
          </p>
          <Field id="op-note" label="Note to the customer (optional)">
            <Textarea
              id="op-note"
              rows={2}
              maxLength={NOTE_MAX}
              value={form.note}
              onChange={(event) => set({ note: event.target.value })}
            />
          </Field>
          {refused.length > 0 ? (
            <Alert tone="destructive" title="The replacement cannot be placed">
              <ul className="list-disc pl-4">
                {refused.map((item) => (
                  <li key={`${item.code}-${item.variantId ?? ""}`}>{item.message}</li>
                ))}
              </ul>
            </Alert>
          ) : (
            <FormError message={failure} />
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={resolve.isPending} aria-busy={resolve.isPending}>
              {resolve.isPending ? "Approving…" : "Approve"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RejectDialog({ problem, onClose }: { problem: OrderProblemDto; onClose: () => void }) {
  const [note, setNote] = useState("");
  const [problemText, setProblemText] = useState<string | undefined>(undefined);
  const resolve = useResolve(problem, () => {
    toast.success("Rejected. The customer sees your reason.");
    onClose();
  });
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const found = rejectProblem(note);
            setProblemText(found);
            if (!found) resolve.mutate(rejectBody(note));
          }}
        >
          <DialogHeader>
            <DialogTitle>Reject the report on {problem.order.number}</DialogTitle>
            <DialogDescription>
              Nothing is refunded or replaced. The customer sees the report as not approved, with
              your reason.
            </DialogDescription>
          </DialogHeader>
          <Field id="op-reject" label="Reason" required error={problemText}>
            <Textarea
              {...describedBy("op-reject", problemText)}
              rows={3}
              maxLength={NOTE_MAX}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
          <FormError message={resolve.error ? errorMessage(resolve.error) : null} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={resolve.isPending}
              aria-busy={resolve.isPending}
            >
              Reject
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ReportDetails({ problem }: { problem: OrderProblemDto }) {
  const decided = problem.status === "approved";
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">What the customer reported</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <ul className="flex flex-col divide-y text-sm" aria-label="Reported lines">
            {problem.lines.map((line) => (
              <li
                key={line.itemId}
                className="flex flex-wrap items-start justify-between gap-2 py-2"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="font-medium break-words">{line.variant.name}</span>
                  <span className="text-xs text-muted-foreground">
                    <span className="font-mono">{line.variant.sku}</span> ·{" "}
                    {ORDER_PROBLEM_KIND_LABELS[line.kind]}
                  </span>
                </span>
                <span className="flex flex-col items-end tabular-nums">
                  <span>
                    {decided && line.approvedQtyMilli !== line.qtyMilli
                      ? `${formatQty(milliQty(decidedQty(line)))} of ${formatQty(milliQty(line.qtyMilli))} approved`
                      : `× ${formatQty(milliQty(line.qtyMilli))}`}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    at <Money value={paisa(line.unitPricePaisa)} />
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <p className="flex justify-between gap-2 border-t pt-3 text-sm font-medium">
            <span>Value at the bill&apos;s prices</span>
            <Money value={problemValue(problem.lines)} />
          </p>
          {problem.note ? (
            <p className="rounded-md bg-muted p-3 text-sm break-words">“{problem.note}”</p>
          ) : (
            <p className="text-sm text-muted-foreground">No note from the customer.</p>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Photos ({problem.photos.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {problem.photos.length === 0 ? (
            <p className="text-sm text-muted-foreground">The customer sent no photos.</p>
          ) : (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Photos">
              {problem.photos.map((photo, index) => (
                <li key={photo.id}>
                  <a href={photo.url} target="_blank" rel="noreferrer" className="block">
                    {/* eslint-disable-next-line @next/next/no-img-element -- a private photo from the API, not an optimisable asset */}
                    <img
                      src={photo.url}
                      alt={`Photo ${index + 1} from the customer`}
                      className="aspect-square w-full rounded-md border object-cover"
                    />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function Decision({ problem }: { problem: OrderProblemDto }) {
  if (problem.status === "open")
    return (
      <Alert tone="warning" title="Waiting for a decision">
        The customer asked for: {remedyLabel(problem.requestedRemedy).toLowerCase()}. Look at the
        photos, then approve or reject.
      </Alert>
    );
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 pt-6 text-sm">
        <span>
          {STAFF_PROBLEM_STATUS_LABELS[problem.status]} by {problem.resolvedBy?.name ?? "—"}
          {problem.resolvedAt ? `, ${formatDateTime(problem.resolvedAt)}` : ""}
        </span>
        {problem.remedy ? (
          <span>
            Remedy: {remedyLabel(problem.remedy)}
            {problem.remedy !== problem.requestedRemedy
              ? ` (asked for: ${remedyLabel(problem.requestedRemedy).toLowerCase()})`
              : ""}
          </span>
        ) : null}
        {problem.resolutionNote ? (
          <p className="rounded-md bg-muted p-3 break-words">“{problem.resolutionNote}”</p>
        ) : null}
        {problem.status === "approved" ? (
          <span className="flex flex-wrap items-center gap-2">
            <Badge tone={REFUND_STATE_TONES[problem.refund.state]}>
              {refundStateLabel(problem.refund.state)}
            </Badge>
            {problem.refund.amountPaisa > 0 ? (
              <Money value={paisa(problem.refund.amountPaisa)} className="font-medium" />
            ) : null}
          </span>
        ) : null}
        {problem.replacementOrder ? (
          <Link href={`/online-orders/${problem.replacementOrder.id}`} className="underline">
            Open replacement order {problem.replacementOrder.number}
          </Link>
        ) : null}
        {problem.saleReturnId ? (
          <Link href={`/sales/returns/${problem.saleReturnId}`} className="underline">
            Open the return
          </Link>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function OrderProblemPage({ id }: { id: string }) {
  const { can } = useSession();
  const router = useRouter();
  const [deciding, setDeciding] = useState<"approve" | "reject" | null>(null);
  const query = useQuery({
    queryKey: problemKeys.one(id),
    queryFn: () => api.get<OrderProblemDto>(`/order-problems/${encodeURIComponent(id)}`),
  });
  const crumbs = [
    { label: "Online orders", href: "/online-orders" },
    { label: "Problems", href: ORDER_PROBLEMS },
  ];
  if (!query.data)
    return (
      <>
        <PageHeader title="Problem report" breadcrumbs={crumbs} />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  const problem = query.data;
  const canDecide = problem.status === "open" && can("order.manage");
  return (
    <>
      <DocumentPage
        title={`Problem with ${problem.order.number}`}
        breadcrumbs={[...crumbs, { label: problem.order.number }]}
        status={<ProblemStatus problem={problem} />}
        facts={[
          { label: "Customer", value: problem.customer.name },
          { label: "Asks for", value: remedyLabel(problem.requestedRemedy) },
          { label: "Reported", value: formatDateTime(problem.reportedAt) },
          {
            label: problem.fresh ? "Fresh goods, window to" : "Window to",
            value: formatDateTime(problem.windowEndsAt),
          },
        ]}
        primaryAction={
          canDecide ? (
            <Button onClick={() => setDeciding("approve")}>
              <BadgeCheck aria-hidden />
              Approve
            </Button>
          ) : undefined
        }
        actions={[
          {
            label: "Open the order",
            icon: ShoppingBag,
            onSelect: () => router.push(`/online-orders/${problem.order.id}`),
          },
          ...(canDecide
            ? [
                {
                  label: "Reject",
                  icon: Ban,
                  destructive: true,
                  onSelect: () => setDeciding("reject"),
                },
              ]
            : []),
        ]}
        tabs={[
          {
            value: "report",
            label: "Report",
            content: (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-[2fr_1fr] lg:items-start">
                <ReportDetails problem={problem} />
                <Decision problem={problem} />
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "order_problem", entityId: problem.id }}
      />
      {deciding === "approve" ? (
        <ApproveDialog problem={problem} onClose={() => setDeciding(null)} />
      ) : null}
      {deciding === "reject" ? (
        <RejectDialog problem={problem} onClose={() => setDeciding(null)} />
      ) : null}
    </>
  );
}

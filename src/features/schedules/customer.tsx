"use client";

import {
  formatQty,
  milliQty,
  ORDER_SCHEDULE_RUN_OUTCOME_LABELS,
  ORDER_SCHEDULE_STATUS_LABELS,
  uuidv7,
  type OrderScheduleDto,
  type StoreBranchDto,
} from "@supershop/shared";
import { CalendarClock, CalendarSync, ChevronRight, Pencil, ShoppingCart } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useMe } from "@/features/auth/api";
import { dhakaToday } from "@/features/online-payments/model";
import { errorMessage } from "@/features/settings/common";
import { addressLine } from "@/features/store/address";
import { useStore } from "@/features/store/store-state";
import { ApiError } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { myActionPath, useMySchedule, useMyScheduleMutation, useMySchedules } from "./api";
import {
  cadenceText,
  createScheduleBody,
  emptyScheduleForm,
  linesFromCart,
  RUN_OUTCOME_TONES,
  SCHEDULE_ACTION_LABELS,
  SCHEDULE_PAYMENT_LABELS,
  scheduleActions,
  SCHEDULE_STATUS_TONES,
  scheduleToForm,
  updateScheduleBody,
  type ScheduleAction,
} from "./model";
import { ScheduleFormView } from "./schedule-form";

const UNAUTHORISED = 401;
const HOME = "/my-account";

/** Signed-in customers only: others go to sign in and come back here. */
export function useCustomerGate(next: string) {
  const router = useRouter();
  const me = useMe();
  const expired = me.error instanceof ApiError && me.error.status === UNAUTHORISED;
  useEffect(() => {
    if (expired) router.replace(`/sign-in?next=${encodeURIComponent(next)}`);
  }, [expired, next, router]);
  return {
    me,
    loading: me.isPending || expired,
    customer: me.data?.user.type === "customer" ? (me.data.customer ?? null) : null,
  };
}

function ScheduleStatus({ schedule }: { schedule: OrderScheduleDto }) {
  return (
    <Badge tone={SCHEDULE_STATUS_TONES[schedule.status]}>
      {ORDER_SCHEDULE_STATUS_LABELS[schedule.status]}
    </Badge>
  );
}

/** "Next: Sun 13 Dec (skipped)", or why there is none. */
function nextText(schedule: OrderScheduleDto): string {
  if (!schedule.nextRunOn) return schedule.status === "paused" ? "Paused" : "No more orders";
  return `Next: ${formatDate(schedule.nextRunOn)}${schedule.skipNext ? " (skipped)" : ""}`;
}

/** The list inside the account page's card, or its loading, error or empty state. */
function ScheduleList() {
  const schedules = useMySchedules(true);
  if (schedules.isPending) return <PageSkeleton rows={2} />;
  if (schedules.isError)
    return <ErrorState error={schedules.error} onRetry={() => void schedules.refetch()} />;
  if (schedules.data.length === 0)
    return (
      <p className="text-sm text-muted-foreground">
        Groceries you buy every week or month can be ordered for you. Fill your cart, then choose
        &ldquo;Order these regularly&rdquo;.
      </p>
    );
  return (
    <ul className="divide-y" aria-label="Regular orders">
      {schedules.data.map((schedule) => (
        <li key={schedule.id}>
          <Link
            href={`/my-account/schedules/${schedule.id}`}
            className="flex items-center justify-between gap-3 py-3 hover:bg-accent/40 focus-visible:outline-2 focus-visible:outline-ring"
          >
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="font-medium break-words">{schedule.name}</span>
              <span className="text-sm text-muted-foreground">
                {cadenceText(schedule.frequency, schedule.nextRunOn)} · {nextText(schedule)}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-2">
              <ScheduleStatus schedule={schedule} />
              <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** ONL-17: the customer's regular orders, on their account page. */
export function MySchedules() {
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="text-base">Regular orders</CardTitle>
        <Button asChild variant="outline" size="sm">
          <Link href="/my-account/schedules/new">
            <CalendarSync aria-hidden />
            Set up a regular order
          </Link>
        </Button>
      </CardHeader>
      <CardContent>
        <ScheduleList />
      </CardContent>
    </Card>
  );
}

/** ONL-17: a new regular order from what is in the cart. */
export function NewSchedule() {
  const gate = useCustomerGate("/my-account/schedules/new");
  const store = useStore();
  const router = useRouter();
  const save = useMyScheduleMutation();
  const [id, setId] = useState(() => uuidv7());
  const today = dhakaToday();
  if (gate.loading || store.branchesLoading) return <PageSkeleton rows={4} />;
  if (gate.me.isError && !(gate.me.error instanceof ApiError))
    return <ErrorState error={gate.me.error} onRetry={() => void gate.me.refetch()} />;
  const branch = store.branch;
  const lines = linesFromCart(store.cart.lines);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <Link href={HOME} className="text-sm text-muted-foreground hover:underline">
          My account
        </Link>
        <h1 className="text-2xl font-semibold">Set up a regular order</h1>
        <p className="text-sm text-muted-foreground">
          We place it for you on the days you choose, from {branch?.name ?? "your shop"}.
        </p>
      </div>
      {!branch || lines.length === 0 ? (
        <EmptyState
          icon={ShoppingCart}
          title="Your cart is empty"
          description="Add the products you want each time to your cart, then come back here."
          action={
            <Button asChild>
              <Link href="/">Start shopping</Link>
            </Button>
          }
        />
      ) : (
        <ScheduleFormView
          branch={branch}
          initial={emptyScheduleForm(today, lines)}
          today={today}
          submitLabel="Set up the regular order"
          pending={save.isPending}
          error={save.error}
          onSubmit={(form) =>
            save.mutate(
              {
                method: "post",
                path: "/store/schedules",
                body: createScheduleBody(id, branch.id, form),
              },
              {
                onSuccess: (schedule) => {
                  toast.success(`${schedule.name} is set up`);
                  router.push(`/my-account/schedules/${schedule.id}`);
                },
                onError: () => setId(uuidv7()),
              },
            )
          }
          footer={
            <Button asChild variant="outline">
              <Link href="/cart">Back to the cart</Link>
            </Button>
          }
        />
      )}
    </div>
  );
}

const ACTION_DONE: Readonly<Record<ScheduleAction, string>> = {
  pause: "Paused",
  resume: "Resumed",
  skip: "The next order is skipped",
  unskip: "The next order will be placed",
  cancel: "Stopped",
};

/** ONL-17: one regular order — its products, what is next, what happened, and changing it. */
export function MySchedulePage({ id }: { id: string }) {
  const gate = useCustomerGate(`/my-account/schedules/${id}`);
  const schedule = useMySchedule(id);
  const store = useStore();
  const act = useMyScheduleMutation();
  const [editing, setEditing] = useState(false);
  const [stopping, setStopping] = useState(false);
  const today = dhakaToday();
  if (gate.loading || schedule.isPending) return <PageSkeleton rows={5} />;
  if (schedule.isError)
    return <ErrorState error={schedule.error} onRetry={() => void schedule.refetch()} />;
  const data = schedule.data;
  const branch: StoreBranchDto | null =
    store.branches.find((entry) => entry.id === data.branch.id) ?? null;
  const run = (action: ScheduleAction) =>
    act.mutate(
      { method: "post", path: myActionPath(data.id, action), body: {} },
      {
        onSuccess: () => {
          toast.success(ACTION_DONE[action]);
          setStopping(false);
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  const actions = scheduleActions(data);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <Link href={HOME} className="text-sm text-muted-foreground hover:underline">
          My account
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold break-words">{data.name}</h1>
          <ScheduleStatus schedule={data} />
        </div>
        <p className="text-sm text-muted-foreground">
          {cadenceText(data.frequency, data.nextRunOn)} from {data.branch.name} · {nextText(data)}
          {data.endsOn ? ` · last on ${formatDate(data.endsOn)}` : ""}
        </p>
      </div>
      {data.skipNext && data.nextRunOn ? (
        <Alert tone="info" title={`No order on ${formatDate(data.nextRunOn)}`}>
          You skipped it; the one after is placed as usual.
        </Alert>
      ) : null}
      {actions.length > 0 && !editing ? (
        <div className="flex flex-wrap gap-2">
          {data.status === "active" || data.status === "paused" ? (
            <Button variant="outline" onClick={() => setEditing(true)} disabled={!branch}>
              <Pencil aria-hidden />
              Change
            </Button>
          ) : null}
          {actions
            .filter((action) => action !== "cancel")
            .map((action) => (
              <Button
                key={action}
                variant="outline"
                disabled={act.isPending}
                onClick={() => run(action)}
              >
                {SCHEDULE_ACTION_LABELS[action]}
              </Button>
            ))}
          <Button variant="outline" onClick={() => setStopping(true)}>
            {SCHEDULE_ACTION_LABELS.cancel}
          </Button>
        </div>
      ) : null}
      {editing && branch ? (
        <ScheduleFormView
          branch={branch}
          initial={scheduleToForm(data, today)}
          today={today}
          submitLabel="Save changes"
          pending={act.isPending}
          error={act.error}
          cartLines={linesFromCart(store.cart.lines)}
          onSubmit={(form) =>
            act.mutate(
              {
                method: "patch",
                path: `/store/schedules/${encodeURIComponent(data.id)}`,
                body: updateScheduleBody(form),
              },
              {
                onSuccess: () => {
                  toast.success("Changes saved");
                  setEditing(false);
                },
              },
            )
          }
          footer={
            <Button type="button" variant="outline" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          }
        />
      ) : (
        <ScheduleDetails schedule={data} />
      )}
      <ConfirmDialog
        open={stopping}
        onOpenChange={setStopping}
        title={`Stop ${data.name}?`}
        description="No more orders are placed. Orders already placed are not changed."
        confirmLabel="Stop it"
        destructive
        pending={act.isPending}
        onConfirm={() => run("cancel")}
      />
    </div>
  );
}

function ScheduleDetails({ schedule }: { schedule: OrderScheduleDto }) {
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_20rem] lg:items-start">
      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Products</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <ul className="divide-y" aria-label="Products in the order">
              {schedule.lines.map((line) => (
                <li key={line.variantId} className="flex justify-between gap-3 px-6 py-3 text-sm">
                  <span className="min-w-0 break-words">{line.name}</span>
                  <span className="tabular-nums">{formatScheduleQty(line.qtyMilli)}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
        <Runs schedule={schedule} orderHref={(orderId) => `/orders/${orderId}`} />
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {schedule.fulfilment === "pickup" ? "Pickup" : "Delivery"}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm">
          <p>
            {schedule.address
              ? addressLine({ ...schedule.address, landmark: undefined })
              : `At ${schedule.branch.name}`}
          </p>
          {schedule.slot ? (
            <p>
              {schedule.slot.startTime}–{schedule.slot.endTime}
            </p>
          ) : null}
          <p>
            {schedule.paymentMethod === "credit" || schedule.paymentMethod === "cod"
              ? SCHEDULE_PAYMENT_LABELS[schedule.paymentMethod]
              : "Paid online"}
          </p>
          {schedule.note ? <p className="text-muted-foreground">“{schedule.note}”</p> : null}
        </CardContent>
      </Card>
    </div>
  );
}

/** Quantities as typed: "× 2", "× 1.5". */
const formatScheduleQty = (qtyMilli: number) => `× ${formatQty(milliQty(qtyMilli))}`;

/** What each run did, newest first, with the order it placed. */
export function Runs({
  schedule,
  orderHref,
}: {
  schedule: OrderScheduleDto;
  orderHref: (orderId: string) => string;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Past orders</CardTitle>
      </CardHeader>
      <CardContent>
        {schedule.runs.length === 0 ? (
          <EmptyState
            icon={CalendarClock}
            title="Nothing placed yet"
            description={
              schedule.nextRunOn
                ? `The first order is placed on ${formatDate(schedule.nextRunOn)}.`
                : "No order was placed."
            }
          />
        ) : (
          <ol className="flex flex-col divide-y" aria-label="Past orders">
            {schedule.runs.map((entry) => (
              <li key={`${entry.runOn}-${entry.at}`} className="flex flex-col gap-1 py-3 text-sm">
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{formatDate(entry.runOn)}</span>
                  <Badge tone={RUN_OUTCOME_TONES[entry.outcome]}>
                    {ORDER_SCHEDULE_RUN_OUTCOME_LABELS[entry.outcome]}
                  </Badge>
                </span>
                {entry.order ? (
                  <Link
                    href={orderHref(entry.order.id)}
                    className="self-start font-mono text-primary underline-offset-4 hover:underline"
                  >
                    {entry.order.number}
                  </Link>
                ) : null}
                {entry.message ? (
                  <span className="text-muted-foreground">{entry.message}</span>
                ) : null}
                <span className="text-xs text-muted-foreground">{formatDateTime(entry.at)}</span>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}

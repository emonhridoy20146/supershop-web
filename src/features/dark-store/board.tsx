"use client";

import {
  DARK_STORE_STAGE_LABELS,
  DARK_STORE_STAGES,
  ORDER_STATUS_LABELS,
  type DarkStoreBoardDto,
  type DarkStoreBoardOrderDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Boxes, LayoutGrid, MapPin, PackageOpen, Route, Settings2, Timer } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useSession } from "@/features/auth/session";
import { errorMessage, fieldErrorsOf } from "@/features/settings/common";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatTime } from "@/lib/format";
import {
  bayProblem,
  bayValue,
  DARK_STORE_SLOTS,
  MAX_PICK_ORDERS,
  pickable,
  pickPathHref,
  secondsLeftNow,
  STAGE_MINUTES,
  timerText,
  timerTone,
  todayText,
  type TimerTone,
} from "./model";

/** ONL-27 (D-209): the dark-store board — every open order against its stage's SLA clock. */

const BOARD_REFRESH_MS = 15_000;
const TICK_MS = 1000;
const TRIPS = "/online-orders/trips";

export const darkStoreKeys = {
  all: ["dark-store"] as const,
  board: (branchId: string) => ["dark-store", "board", branchId] as const,
  slots: (branchId: string) => ["dark-store", "slots", branchId] as const,
  slotting: (branchId: string) => ["dark-store", "slotting", branchId] as const,
  pickPath: (ids: readonly string[]) => ["dark-store", "pick-path", ...ids] as const,
};

/** The time now, every second, so the board's clocks run between refreshes. */
function useSecondTick(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), TICK_MS);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

const TIMER_CLASSES: Readonly<Record<TimerTone, string>> = {
  destructive: "text-destructive-strong font-semibold",
  warning: "text-warning-strong font-semibold",
  neutral: "text-foreground",
};

/** Where a packed order waits for its rider: set, change or clear the bay. */
export function BayDialog({
  order,
  onClose,
}: {
  order: { readonly id: string; readonly number: string; readonly bay: string | null };
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [text, setText] = useState(order.bay ?? "");
  const [tried, setTried] = useState(false);
  const save = useMutation({
    mutationFn: (bay: string | null) =>
      api.put(`/dark-store/orders/${encodeURIComponent(order.id)}/bay`, { bay }),
    onSuccess: (_, bay) => {
      void queryClient.invalidateQueries({ queryKey: darkStoreKeys.all });
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
      toast.success(bay ? `${order.number} waits in bay ${bay}` : `${order.number} has no bay now`);
      onClose();
    },
  });
  const problem = bayProblem(text) ?? fieldErrorsOf(save.error).bay;
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            setTried(true);
            if (bayProblem(text)) return;
            save.mutate(bayValue(text) || null);
          }}
        >
          <DialogHeader>
            <DialogTitle>Handover bay for {order.number}</DialogTitle>
            <DialogDescription>
              Where the packed bags wait for the rider. Leave it empty to clear it.
            </DialogDescription>
          </DialogHeader>
          <Field id="bay" label="Bay" error={tried ? problem : undefined}>
            <Input
              id="bay"
              value={text}
              autoFocus
              placeholder="e.g. B-03"
              autoCapitalize="characters"
              onChange={(event) => setText(event.target.value)}
            />
          </Field>
          <FormError
            message={
              save.isError && !fieldErrorsOf(save.error).bay ? errorMessage(save.error) : null
            }
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending} aria-busy={save.isPending}>
              Save bay
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function StageTotals({ board }: { board: DarkStoreBoardDto }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-3" aria-label="Today by stage">
      {DARK_STORE_STAGES.map((stage) => (
        <li key={stage}>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {DARK_STORE_STAGE_LABELS[stage]}
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-0.5">
              <span className="text-lg font-semibold">{todayText(board.today[stage])}</span>
              <span className="text-xs text-muted-foreground">
                Within {board.sla[STAGE_MINUTES[stage]]} min
                {board.today[stage].late > 0 ? ` · ${board.today[stage].late} late today` : ""}
              </span>
            </CardContent>
          </Card>
        </li>
      ))}
    </ul>
  );
}

function BoardOrder({
  order,
  board,
  now,
  selected,
  onSelect,
  onBay,
}: {
  order: DarkStoreBoardOrderDto;
  board: DarkStoreBoardDto;
  now: Date;
  selected: boolean;
  onSelect: (on: boolean) => void;
  onBay?: () => void;
}) {
  const seconds = secondsLeftNow(order, board.generatedAt, now);
  const tone = timerTone(seconds, order.stage, board.sla);
  const checkId = `pick-${order.id}`;
  return (
    <li
      className={cn(
        "flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between",
        tone === "destructive" && "border-destructive/50",
      )}
    >
      <div className="flex min-w-0 items-start gap-3">
        {pickable(order) ? (
          <Checkbox
            id={checkId}
            checked={selected}
            onCheckedChange={(on) => onSelect(on === true)}
            aria-label={`Pick ${order.number}`}
            className="mt-1"
          />
        ) : (
          <span className="size-4 shrink-0" aria-hidden />
        )}
        <span className="flex min-w-0 flex-col gap-0.5">
          <Link
            href={`/online-orders/${order.id}`}
            className="font-mono text-sm font-medium hover:underline"
          >
            {order.number}
          </Link>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <Badge tone={order.late || seconds < 0 ? "destructive" : "neutral"}>
              {DARK_STORE_STAGE_LABELS[order.stage]}
            </Badge>
            <span>{ORDER_STATUS_LABELS[order.status]}</span>
            <span>since {formatTime(order.stageStartedAt)}</span>
            {order.assignedTo ? <span>Rider: {order.assignedTo.name}</span> : null}
            {order.trip ? (
              <Link
                href={`${TRIPS}/${order.trip.id}`}
                className="underline-offset-4 hover:underline"
              >
                Trip {order.trip.number}
              </Link>
            ) : null}
          </span>
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-3 pl-7 sm:pl-0">
        {order.stage === "handover" ? (
          <Button variant="outline" size="sm" onClick={onBay}>
            <MapPin aria-hidden />
            {order.bay ? `Bay ${order.bay}` : "Set bay"}
          </Button>
        ) : null}
        <span className="flex flex-col items-end">
          <span
            className={cn("tabular-nums", TIMER_CLASSES[tone])}
            role="timer"
            aria-label={`${order.number}: ${timerText(seconds)}`}
          >
            {timerText(seconds)}
          </span>
          <span className="text-xs text-muted-foreground">due {formatTime(order.dueAt)}</span>
        </span>
      </div>
    </li>
  );
}

/** `/online-orders/dark-store`: the active branch's open orders, most urgent first. */
export function DarkStoreBoard() {
  const router = useRouter();
  const { can, activeBranch } = useSession();
  const branchId = activeBranch?.id ?? null;
  const now = useSecondTick();
  const [selected, setSelected] = useState<readonly string[]>([]);
  const [bayFor, setBayFor] = useState<DarkStoreBoardOrderDto | null>(null);
  const board = useQuery({
    queryKey: darkStoreKeys.board(branchId ?? ""),
    queryFn: () =>
      api.get<DarkStoreBoardDto>("/dark-store/board", { query: { branchId: branchId ?? "" } }),
    enabled: branchId !== null,
    refetchInterval: BOARD_REFRESH_MS,
  });
  const open = board.data?.orders ?? [];
  const chosen = selected.filter((id) => open.some((order) => order.id === id && pickable(order)));
  const header = (
    <PageHeader
      title="Dark store"
      description="Every open order against its stage's clock: waiting to be picked, picking, waiting for a rider."
      breadcrumbs={[{ label: "Online orders", href: "/online-orders" }, { label: "Dark store" }]}
      primaryAction={
        can("order.pick") ? (
          <Button disabled={chosen.length === 0} onClick={() => router.push(pickPathHref(chosen))}>
            <Route aria-hidden />
            {chosen.length > 0 ? `Pick together (${chosen.length})` : "Pick together"}
          </Button>
        ) : undefined
      }
      actions={[
        { label: "Pick slots", icon: LayoutGrid, onSelect: () => router.push(DARK_STORE_SLOTS) },
        { label: "Rider trips", icon: Boxes, onSelect: () => router.push(TRIPS) },
        {
          label: "Dark-store rules",
          icon: Settings2,
          onSelect: () => router.push("/settings/rules"),
        },
      ]}
    />
  );
  if (!branchId)
    return (
      <>
        {header}
        <EmptyState
          icon={Timer}
          title="Choose a branch"
          description="The board shows one branch's orders. Pick the branch at the top of the screen."
        />
      </>
    );
  if (board.isPending)
    return (
      <>
        {header}
        <PageSkeleton rows={4} />
      </>
    );
  if (board.isError)
    return (
      <>
        {header}
        <ErrorState error={board.error} onRetry={() => void board.refetch()} />
      </>
    );
  const data = board.data;
  const toggle = (id: string, on: boolean) =>
    setSelected((before) => {
      const rest = before.filter((entry) => entry !== id);
      if (!on) return rest;
      if (rest.length >= MAX_PICK_ORDERS) {
        toast.info(`Pick at most ${MAX_PICK_ORDERS} orders together`);
        return rest;
      }
      return [...rest, id];
    });
  return (
    <>
      {header}
      <div className="flex flex-col gap-4">
        {data.darkStore ? null : (
          <Alert tone="info" title={`${data.branch.name} is not in dark-store mode`}>
            The clocks run, but late stages do not alert the managers. Turn on “Dark store” for this
            branch in{" "}
            <Link href="/settings/rules" className="underline">
              the rules
            </Link>
            .
          </Alert>
        )}
        <StageTotals board={data} />
        {data.orders.length === 0 ? (
          <EmptyState
            icon={PackageOpen}
            title="No open orders"
            description="Orders waiting to be picked, being picked or waiting for a rider show here."
          />
        ) : (
          <ul className="flex flex-col gap-2" aria-label="Open orders, most urgent first">
            {data.orders.map((order) => (
              <BoardOrder
                key={order.id}
                order={order}
                board={data}
                now={now}
                selected={chosen.includes(order.id)}
                onSelect={(on) => toggle(order.id, on)}
                onBay={can("order.pick") ? () => setBayFor(order) : undefined}
              />
            ))}
          </ul>
        )}
      </div>
      {bayFor ? <BayDialog order={bayFor} onClose={() => setBayFor(null)} /> : null}
    </>
  );
}

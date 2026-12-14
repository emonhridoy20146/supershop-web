"use client";

import {
  BUSINESS_RULES,
  businessDateOf,
  type AttendanceDto,
  type LeaveRequestDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, LogIn, LogOut, MapPin } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormError } from "@/components/form/field";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { useSession } from "@/features/auth/session";
import { detailedError } from "@/features/finance/common";
import { api, ApiError } from "@/lib/api";
import { formatTime } from "@/lib/format";
import { hrKeys, useHrMutation } from "./api";
import { AttendanceStatusBadge } from "./attendance";
import { PayslipList } from "./payslip-list";
import { dateRange, daysText, LeaveBalances, LeaveForm, LeaveStatusBadge } from "./leave";

/** Where the phone is, when it says; null when it will not (a phone clock-in needs it). */
function currentPosition(): Promise<{ lat: number; lng: number } | null> {
  if (typeof navigator === "undefined" || !("geolocation" in navigator))
    return Promise.resolve(null);
  return new Promise((resolve) =>
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ lat: position.coords.latitude, lng: position.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    ),
  );
}

function clockMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.rule === BUSINESS_RULES.OUTSIDE_GEOFENCE) {
      const distance = (error.details as { distanceMeters?: number } | undefined)?.distanceMeters;
      return distance
        ? `You are ${distance.toLocaleString("en-US")} m from the branch. Clock in at the shop.`
        : "You are not at the branch. Clock in at the shop.";
    }
  }
  return error instanceof ApiError
    ? detailedError(error)
    : error instanceof Error
      ? error.message
      : detailedError(error);
}

/** HRM-04: clock in and out from the phone (the branch area decides if it needs approval). */
function ClockCard() {
  const queryClient = useQueryClient();
  const today = businessDateOf(new Date());
  // Today's own record (HRM-11), so the card shows where the day stands on opening.
  const todays = useQuery({
    queryKey: hrKeys.list("my-attendance", { today }),
    queryFn: async () =>
      (
        await api.list<AttendanceDto>("/attendance/me", {
          query: { from: today, to: today, pageSize: 1 },
        })
      ).data[0] ?? null,
  });
  const last = todays.data ?? null;
  const clock = useMutation({
    mutationFn: async (action: "in" | "out") => {
      const where = await currentPosition();
      if (!where)
        throw new Error(
          "Your phone did not share its location. Allow this page to use your location, then try again.",
        );
      return api.post<AttendanceDto>("/attendance/clock", { action, source: "phone", ...where });
    },
    onSuccess: (record, action) => {
      queryClient.setQueryData(hrKeys.list("my-attendance", { today }), record);
      void queryClient.invalidateQueries({ queryKey: hrKeys.all });
      toast.success(
        action === "in"
          ? `Clocked in at ${record.clockIn ? formatTime(record.clockIn) : "now"}`
          : `Clocked out at ${record.clockOut ? formatTime(record.clockOut) : "now"}`,
      );
    },
  });
  return (
    <section
      aria-labelledby="clock-title"
      className="flex flex-col gap-3 rounded-xl border bg-card p-4"
    >
      <h2 id="clock-title" className="text-lg font-semibold">
        Today
      </h2>
      <p className="flex items-center gap-1 text-sm text-muted-foreground">
        <MapPin aria-hidden className="size-4" />
        Your phone&apos;s location is sent to check you are at the branch.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Button
          size="lg"
          className="min-h-14"
          onClick={() => clock.mutate("in")}
          disabled={clock.isPending || Boolean(last?.clockIn)}
          aria-busy={clock.isPending && clock.variables === "in"}
        >
          <LogIn aria-hidden />
          Clock in
        </Button>
        <Button
          size="lg"
          variant="outline"
          className="min-h-14"
          onClick={() => clock.mutate("out")}
          disabled={clock.isPending || !last?.clockIn || Boolean(last.clockOut)}
          aria-busy={clock.isPending && clock.variables === "out"}
        >
          <LogOut aria-hidden />
          Clock out
        </Button>
      </div>
      {todays.isPending ? (
        <PageSkeleton rows={1} />
      ) : todays.isError ? (
        <ErrorState error={todays.error} onRetry={() => void todays.refetch()} />
      ) : !last ? (
        <p className="text-sm text-muted-foreground" role="status">
          Not clocked in today.
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-2 text-sm" role="status">
          <span>
            In {last.clockIn ? formatTime(last.clockIn) : "—"} · Out{" "}
            {last.clockOut ? formatTime(last.clockOut) : "—"}
          </span>
          <AttendanceStatusBadge status={last.status} />
          {last.status === "pending" ? (
            <span className="text-muted-foreground">Your manager approves it.</span>
          ) : null}
        </div>
      )}
      <FormError message={clock.isError ? clockMessage(clock.error) : null} />
    </section>
  );
}

function MyLeave() {
  const mutation = useHrMutation<LeaveRequestDto>();
  const [asking, setAsking] = useState(false);
  const [cancelling, setCancelling] = useState<LeaveRequestDto | null>(null);
  const today = businessDateOf(new Date());
  const requests = useQuery({
    queryKey: hrKeys.list("leave", { mine: true, self: true }),
    queryFn: () =>
      api.list<LeaveRequestDto>("/leave", {
        query: { mine: "true", pageSize: 20, sort: "-fromDate" },
      }),
  });
  return (
    <section aria-labelledby="leave-title" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 id="leave-title" className="text-lg font-semibold">
          Leave
        </h2>
        <Button onClick={() => setAsking(true)}>
          <CalendarPlus aria-hidden />
          Ask for leave
        </Button>
      </div>
      <LeaveBalances employeeId="me" compact />
      {requests.isPending ? (
        <PageSkeleton rows={2} />
      ) : requests.isError ? (
        <ErrorState error={requests.error} onRetry={() => void requests.refetch()} />
      ) : requests.data.data.length === 0 ? (
        <EmptyState
          icon={CalendarPlus}
          title="No leave asked for"
          description="Ask here; your manager decides and you see the answer."
        />
      ) : (
        <ul className="flex flex-col gap-2" aria-label="My leave">
          {requests.data.data.map((request) => (
            <li
              key={request.id}
              className="flex flex-col gap-1 rounded-xl border bg-card p-3 text-sm"
            >
              <span className="flex items-start justify-between gap-2">
                <span className="font-medium">{request.leaveType.name}</span>
                <LeaveStatusBadge status={request.status} />
              </span>
              <span className="text-muted-foreground">
                {dateRange(request.fromDate, request.toDate)} · {daysText(request.days)}
              </span>
              {request.decisionNote ? <span>{request.decisionNote}</span> : null}
              {(request.status === "requested" || request.status === "approved") &&
              request.fromDate > today ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="self-start"
                  onClick={() => setCancelling(request)}
                  aria-label={`Cancel ${request.leaveType.name}, ${dateRange(request.fromDate, request.toDate)}`}
                >
                  Cancel
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent>
          {asking ? <LeaveForm mine onDone={() => setAsking(false)} /> : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={cancelling !== null}
        onOpenChange={(open) => (open ? null : setCancelling(null))}
        title="Cancel this leave?"
        description="The days go back to your balance."
        confirmLabel="Cancel leave"
        destructive
        pending={mutation.isPending}
        onConfirm={() =>
          cancelling &&
          mutation.mutate(
            { method: "post", path: `/leave/${cancelling.id}/cancel` },
            {
              onSuccess: () => {
                toast.success("Leave cancelled");
                setCancelling(null);
              },
              onError: (failure) => toast.error(detailedError(failure)),
            },
          )
        }
      />
    </section>
  );
}

/** HRM-11: a staff member's own page on the phone — clock in, leave, payslips. */
export function SelfService() {
  const { me } = useSession();
  return (
    <>
      <p className="text-sm text-muted-foreground">{me.user.name}</p>
      <ClockCard />
      <MyLeave />
      <section aria-labelledby="payslips-title" className="flex flex-col gap-3">
        <h2 id="payslips-title" className="text-lg font-semibold">
          Payslips
        </h2>
        <PayslipList mine />
      </section>
    </>
  );
}

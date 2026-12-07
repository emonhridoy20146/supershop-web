"use client";

import type { ImpersonationDto } from "@supershop/shared";
import { Eye, History } from "lucide-react";
import type { ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { describedBy, Field } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { errorMessage } from "@/features/settings/common";
import { formatDateTime } from "@/lib/format";
import { useMyViews, useViewAs, useViewAsHistory } from "./api";
import {
  clockText,
  emptyViewAs,
  MAX_MINUTES,
  MIN_MINUTES,
  secondsLeft,
  sessionStateText,
  viewAsBody,
  viewAsProblems,
  type ViewAsForm,
} from "./view-as-model";

const TICK_MS = 1_000;

/** OPS-08: starts a read-only view of the system as `user` (support), then opens their dashboard. */
export function ViewAsDialog({
  user,
  open,
  onOpenChange,
}: {
  user: { id: string; name: string };
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const { start } = useViewAs();
  const [form, setForm] = useState<ViewAsForm>(emptyViewAs);
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const close = (next: boolean) => {
    if (!next) {
      setForm(emptyViewAs);
      setProblems({});
      setFailure(null);
    }
    onOpenChange(next);
  };
  const submit = async () => {
    const found = viewAsProblems(form);
    setProblems(found);
    setFailure(null);
    if (Object.keys(found).length > 0) return;
    try {
      await start.mutateAsync(viewAsBody(user.id, form));
      close(false);
      toast.success(`Viewing as ${user.name}`);
      router.push("/dashboard");
    } catch (caught) {
      setFailure(errorMessage(caught));
    }
  };
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>View as {user.name}?</DialogTitle>
            <DialogDescription>
              You see the system exactly as they do, read-only: nothing can be changed. They are
              told, and the view is kept in the audit log.
            </DialogDescription>
          </DialogHeader>
          <Field id="view-as-reason" label="Why" required error={problems.reason}>
            <Textarea
              {...describedBy("view-as-reason", problems.reason)}
              value={form.reason}
              onChange={(event) => setForm({ ...form, reason: event.target.value })}
              placeholder="e.g. They cannot find the stock count screen"
            />
          </Field>
          <Field
            id="view-as-minutes"
            label="For how long (minutes)"
            hint={`${MIN_MINUTES} to ${MAX_MINUTES}; it ends on its own.`}
            error={problems.minutes}
          >
            <Input
              {...describedBy("view-as-minutes", problems.minutes)}
              inputMode="numeric"
              value={form.minutes}
              onChange={(event) => setForm({ ...form, minutes: event.target.value })}
            />
          </Field>
          {failure ? (
            <p role="alert" className="text-sm text-destructive-strong">
              {failure}
            </p>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => close(false)} disabled={start.isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={start.isPending}>
              <Eye aria-hidden />
              View as {user.name}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), TICK_MS);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/**
 * OPS-08: the permanent band while someone views the system as another user: who, that it is
 * read-only, the time left, and Stop.
 */
export function ViewAsBanner() {
  const router = useRouter();
  const { me } = useSession();
  const { stop } = useViewAs();
  const now = useNow();
  const view = me.impersonation;
  if (!view) return null;
  const left = secondsLeft(view.endsAt, now);
  const end = () =>
    stop.mutate(undefined, {
      onSuccess: () => {
        toast.success("Back to your own account");
        router.push(`/settings/users/${me.user.id}`);
      },
      onError: (error) => toast.error(errorMessage(error)),
    });
  return (
    <div
      role="status"
      aria-label="Viewing as another user"
      className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-warning-soft px-4 py-2 text-sm text-warning-strong"
    >
      <Eye className="size-4 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1">
        <span className="font-semibold">Viewing as {me.user.name}</span> — read-only. Started by{" "}
        {view.by.name}.{" "}
        <span className="tabular-nums">{left > 0 ? `${clockText(left)} left` : "Time is up"}</span>
      </p>
      <Button size="sm" variant="outline" onClick={end} disabled={stop.isPending}>
        Stop viewing
      </Button>
    </div>
  );
}

function SessionRow({ session, who }: { session: ImpersonationDto; who?: ReactNode }) {
  return (
    <li className="flex flex-col gap-1 border-b py-3 last:border-b-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">
          {who ?? (
            <>
              {session.impersonator.name} viewed as{" "}
              <Link href={`/settings/users/${session.target.id}`} className="underline">
                {session.target.name}
              </Link>
            </>
          )}
        </span>
        <Badge tone={session.active ? "warning" : "neutral"}>{sessionStateText(session)}</Badge>
      </div>
      <p className="text-sm">{session.reason}</p>
      <p className="text-xs text-muted-foreground">
        {formatDateTime(session.startedAt)} to {formatDateTime(session.endedAt ?? session.endsAt)}
      </p>
    </li>
  );
}

function Pager({
  page,
  total,
  pageSize,
  onPage,
}: {
  page: number;
  total: number;
  pageSize: number;
  onPage: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="flex items-center justify-between gap-2 pt-3 text-sm">
      <span className="text-muted-foreground">
        {total} session{total === 1 ? "" : "s"}
      </span>
      <span className="flex items-center gap-2">
        <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Previous
        </Button>
        <span className="tabular-nums">
          {page} / {pages}
        </span>
        <Button
          size="sm"
          variant="outline"
          disabled={page >= pages}
          onClick={() => onPage(page + 1)}
        >
          Next
        </Button>
      </span>
    </div>
  );
}

/** OPS-08: every view-as session, newest first (`platform.impersonate`). */
export function ViewAsHistory() {
  const [page, setPage] = useState(1);
  const history = useViewAsHistory({ page });
  const crumbs = [{ label: "Settings", href: "/settings" }, { label: "View-as sessions" }];
  const header = (
    <PageHeader
      title="View-as sessions"
      description="Every time support viewed the system as a user: who, as whom, why and for how long."
      breadcrumbs={crumbs}
    />
  );
  if (history.isPending)
    return (
      <>
        {header}
        <PageSkeleton rows={4} />
      </>
    );
  if (history.isError)
    return (
      <>
        {header}
        <ErrorState error={history.error} onRetry={() => void history.refetch()} />
      </>
    );
  const { data, meta } = history.data;
  return (
    <>
      {header}
      {data.length === 0 ? (
        <EmptyState
          icon={History}
          title="Nobody has viewed as a user yet"
          description="Start one from a user's page with “View as this user”."
          action={
            <Button asChild variant="outline">
              <Link href="/settings/users">Open users</Link>
            </Button>
          }
        />
      ) : (
        <Card>
          <CardContent>
            <ul aria-label="View-as sessions">
              {data.map((session) => (
                <SessionRow key={session.id} session={session} />
              ))}
            </ul>
            <Pager page={page} total={meta.total} pageSize={meta.pageSize} onPage={setPage} />
          </CardContent>
        </Card>
      )}
    </>
  );
}

/**
 * OPS-08: on the person's own account page, every time support viewed the system as them
 * (the `impersonation.started` notification links here).
 */
export function MyViewsCard({ className }: { className?: string }) {
  const [page, setPage] = useState(1);
  const views = useMyViews(page);
  let body: ReactNode;
  if (views.isError) body = <ErrorState error={views.error} onRetry={() => void views.refetch()} />;
  else if (views.isPending) body = <PageSkeleton rows={2} />;
  else if (views.data.data.length === 0)
    body = <p className="text-sm text-muted-foreground">Nobody has viewed the system as you.</p>;
  else
    body = (
      <>
        <ul aria-label="Support views of your account">
          {views.data.data.map((session) => (
            <SessionRow
              key={session.id}
              session={session}
              who={`${session.impersonator.name} viewed the system as you`}
            />
          ))}
        </ul>
        <Pager
          page={page}
          total={views.data.meta.total}
          pageSize={views.data.meta.pageSize}
          onPage={setPage}
        />
      </>
    );
  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle>Support views of your account</CardTitle>
        <CardDescription>
          Each time someone saw the system as you, read-only, to help. Tell your manager about any
          you do not recognise.
        </CardDescription>
      </CardHeader>
      <CardContent>{body}</CardContent>
    </Card>
  );
}

"use client";

import {
  APPROVAL_REQUEST_STATUSES,
  APPROVAL_STEP_ACTION_LABELS,
  paisa,
  WORKFLOW_DOC_TYPE_LABELS,
  WORKFLOW_DOC_TYPES,
  type ApprovalRequestDto,
  type WorkflowDocType,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  ArrowUpRight,
  CheckCircle2,
  FileCheck2,
  GitBranch,
  Inbox,
  ShieldAlert,
  UserRoundCheck,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { Field } from "@/components/form/field";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { errorMessage, useAllBranches, useEveryRole } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { api, ApiError } from "@/lib/api";
import { formatDateTime, formatRelative } from "@/lib/format";
import { LEVEL_STATE, progressText, REQUEST_STATUS, rolesText, workflowDocLink } from "./model";
import { useWorkflowMutation, workflowKeys } from "./api";

/** WFL-01…04: the approvals section — everything waiting, the rule-based requests and set-up. */
export function ApprovalsNav() {
  const { can } = useSession();
  const tabs: (SectionTab & { show: boolean })[] = [
    {
      href: "/approvals",
      label: "Waiting for me",
      icon: Inbox,
      show: can("notification.view"),
      match: (pathname) => pathname === "/approvals",
    },
    {
      href: "/approvals/requests",
      label: "Approval requests",
      icon: FileCheck2,
      show: can("approval.view"),
    },
    {
      href: "/approvals/rules",
      label: "Rules",
      icon: GitBranch,
      show: can("approval_rule.manage"),
    },
    {
      href: "/approvals/delegations",
      label: "Delegations",
      icon: UserRoundCheck,
      show: can("approval.view"),
    },
    {
      href: "/approvals/duty-conflicts",
      label: "Duty conflicts",
      icon: ShieldAlert,
      show: can("approval_rule.manage"),
    },
  ];
  return <SectionTabs label="Approvals" tabs={tabs.filter((tab) => tab.show)} />;
}

export function RequestStatusBadge({ status }: { status: ApprovalRequestDto["status"] }) {
  const shown = REQUEST_STATUS[status];
  return <Badge tone={shown.tone}>{shown.label}</Badge>;
}

const requestRoute = (id: string) => `/approvals/requests/${id}`;

const requestColumns: ColumnDef<ApprovalRequestDto>[] = [
  {
    id: "document",
    header: "Document",
    cell: ({ row }) => (
      <Link href={requestRoute(row.original.id)} className="flex min-w-40 flex-col hover:underline">
        <span className="font-medium">{row.original.summary}</span>
        <span className="text-xs text-muted-foreground">
          {WORKFLOW_DOC_TYPE_LABELS[row.original.docType]} · {row.original.rule.name}
        </span>
      </Link>
    ),
    meta: { label: "Document", csv: (row) => row.summary },
  },
  {
    id: "amountPaisa",
    header: "Amount",
    cell: ({ row }) => <Money value={paisa(row.original.amountPaisa)} />,
    meta: {
      label: "Amount",
      align: "right",
      sortField: "amountPaisa",
      csv: (row) => String(row.amountPaisa),
    },
  },
  {
    id: "progress",
    header: "Stage",
    cell: ({ row }) => (
      <span className="flex flex-col gap-0.5">
        <span className="text-sm">{progressText(row.original)}</span>
        {row.original.canDecide ? (
          <span className="text-xs font-medium text-warning-strong">Your decision</span>
        ) : null}
      </span>
    ),
    meta: { label: "Stage", csv: (row) => progressText(row) },
  },
  {
    id: "branch",
    header: "Branch",
    cell: ({ row }) => row.original.branch.code,
    meta: { label: "Branch", lowPriority: true, csv: (row) => row.branch.code },
  },
  {
    id: "requestedAt",
    header: "Asked",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span>{row.original.requestedBy.name}</span>
        <time
          dateTime={row.original.requestedAt}
          title={formatDateTime(row.original.requestedAt)}
          className="text-xs text-muted-foreground"
        >
          {formatRelative(row.original.requestedAt)}
        </time>
      </span>
    ),
    meta: {
      label: "Asked",
      sortField: "requestedAt",
      lowPriority: true,
      csv: (row) => row.requestedAt,
    },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <RequestStatusBadge status={row.original.status} />,
    meta: { label: "Status", csv: (row) => REQUEST_STATUS[row.status].label },
  },
];

/** WFL-01…03: approval requests raised by the rules, with the level each waits at. */
export function ApprovalRequestsList() {
  const router = useRouter();
  const branches = useAllBranches("active");
  const screen = useListScreen<ApprovalRequestDto>({
    screen: "approvals.requests",
    path: "/approvals/requests",
    queryKey: (query) => workflowKeys.list("requests", query),
    sort: "-requestedAt",
    filters: { status: "pending", docType: "", branchId: "", mine: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Approval requests"
        description="Documents an approval rule holds until each level has approved. You see the document types you may approve."
      />
      <DataTable
        {...screen.tableProps}
        columns={requestColumns}
        getRowId={(row) => row.id}
        onOpen={(row) => router.push(requestRoute(row.id))}
        caption="Approval requests"
        exportName="approval-requests"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Document number or description",
            }}
            filters={[
              {
                key: "mine",
                label: "Waiting for",
                value: state.filters.mine ?? "",
                options: [
                  { value: "", label: "Anyone" },
                  { value: "true", label: "Me" },
                ],
                onChange: (mine) => update({ mine }),
              },
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  { value: "", label: "Any status" },
                  ...APPROVAL_REQUEST_STATUSES.map((value) => ({
                    value,
                    label: REQUEST_STATUS[value].label,
                  })),
                ],
                onChange: (status) => update({ status }),
              },
              {
                key: "docType",
                label: "Document",
                value: state.filters.docType ?? "",
                options: [
                  { value: "", label: "Every document" },
                  ...WORKFLOW_DOC_TYPES.map((value) => ({
                    value,
                    label: WORKFLOW_DOC_TYPE_LABELS[value],
                  })),
                ],
                onChange: (docType) => update({ docType }),
              },
              {
                key: "branchId",
                label: "Branch",
                value: state.filters.branchId ?? "",
                options: [
                  { value: "", label: "Every branch" },
                  ...(branches.data ?? []).map((branch) => ({
                    value: branch.id,
                    label: `${branch.code} · ${branch.name}`,
                  })),
                ],
                onChange: (branchId) => update({ branchId }),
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
              <span className="font-medium">{row.summary}</span>
              <RequestStatusBadge status={row.status} />
            </div>
            <span className="text-sm text-muted-foreground">
              {WORKFLOW_DOC_TYPE_LABELS[row.docType]} · {row.branch.code}
            </span>
            <span className="flex items-baseline justify-between gap-2 text-sm">
              <span>{progressText(row)}</span>
              <Money value={paisa(row.amountPaisa)} />
            </span>
            {row.canDecide ? (
              <span className="text-xs font-medium text-warning-strong">Your decision</span>
            ) : null}
          </div>
        )}
        empty={
          <EmptyState
            icon={FileCheck2}
            title={screen.filtered ? "No requests match" : "No approval requests"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "A request appears when a document meets an approval rule."
            }
          />
        }
      />
    </>
  );
}

/** Role names by id, for the approvers of each level. */
function useRoleNames(): ReadonlyMap<string, string> {
  const { can } = useSession();
  const roles = useEveryRole("all", can("role.view"));
  return new Map((roles.data ?? []).map((role) => [role.id, role.name]));
}

/** The levels of a request: who approves each and where it stands. */
export function RequestLevels({ request }: { request: ApprovalRequestDto }) {
  const roleNames = useRoleNames();
  return (
    <ol className="flex flex-col gap-3" aria-label="Approval levels">
      {request.levels.map((level) => {
        const state = LEVEL_STATE[level.state];
        const approvers = [
          ...rolesText(level.approverRoleIds, roleNames),
          ...(level.approverUserIds.length > 0
            ? [
                `${String(level.approverUserIds.length)} named ${level.approverUserIds.length === 1 ? "person" : "people"}`,
              ]
            : []),
        ];
        return (
          <li
            key={level.level}
            className="flex flex-col gap-1 rounded-lg border p-3"
            aria-current={level.state === "current" ? "step" : undefined}
          >
            <span className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium">
                {level.level}. {level.name}
              </span>
              <span className="flex gap-1">
                {level.escalated ? <Badge tone="warning">Escalated</Badge> : null}
                <Badge tone={state.tone}>{state.label}</Badge>
              </span>
            </span>
            <span className="text-sm text-muted-foreground">
              Approved by: {approvers.join(", ")}
            </span>
            {level.escalateAfterHours === null ? null : (
              <span className="text-xs text-muted-foreground">
                After {level.escalateAfterHours} h without a decision it also goes to{" "}
                {rolesText(level.escalateToRoleIds, roleNames).join(", ")}.
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

export function RequestSteps({ request }: { request: ApprovalRequestDto }) {
  if (request.steps.length === 0)
    return <p className="text-sm text-muted-foreground">No decisions yet.</p>;
  return (
    <ol className="flex flex-col gap-2" aria-label="Decisions">
      {request.steps.map((step) => (
        <li
          key={`${String(step.level)}-${step.at}-${step.action}`}
          className="flex flex-col gap-0.5 border-l-2 pl-3 text-sm"
        >
          <span>
            <span className="font-medium">{step.by?.name ?? "System"}</span>{" "}
            <span className="text-muted-foreground">
              {APPROVAL_STEP_ACTION_LABELS[step.action].toLowerCase()} level {step.level}
              {step.onBehalfOf ? ` for ${step.onBehalfOf.name}` : ""}
            </span>
          </span>
          <time dateTime={step.at} className="text-xs text-muted-foreground">
            {formatDateTime(step.at)}
          </time>
          {step.comment ? <span>“{step.comment}”</span> : null}
        </li>
      ))}
    </ol>
  );
}

/** Which rule message the API gave for a decision, in words for the person deciding. */
function decisionError(failure: unknown): string {
  if (!(failure instanceof ApiError)) return errorMessage(failure);
  if (failure.rule === "SELF_APPROVAL") return "You asked for this; someone else must decide.";
  if (failure.rule === "APPROVAL_ALREADY_GIVEN")
    return "You have already approved an earlier level of this request.";
  if (failure.rule === "APPROVAL_STATE")
    return "This request has already been decided. Reload to see the outcome.";
  return failure.message;
}

const REJECT_HINT = "The request ends here and the document goes back to the person who asked.";
const approveHint = (lastLevel: boolean) =>
  lastLevel
    ? "This is the last level: the document is approved when you confirm."
    : "Your level is approved; the request then waits for the next level.";

/** The toast after a decision: approved outright, or recorded with the next level still to come. */
function decidedText(
  request: ApprovalRequestDto,
  rejecting: boolean,
  result: ApprovalRequestDto,
): string {
  if (rejecting) return `${request.summary} rejected`;
  if (result.status === "approved") return `${request.summary} approved`;
  return `Your approval is recorded; ${progressText(result).toLowerCase()} decides next`;
}

/**
 * WFL-03: approve or reject the current level. Approving the last level runs the document's own
 * approval (a purchase order gets its number, an adjustment posts, a batch can be paid).
 */
export function DecisionDialog({
  request,
  decision,
  onOpenChange,
}: {
  request: ApprovalRequestDto;
  decision: "approve" | "reject" | null;
  onOpenChange: (open: boolean) => void;
}) {
  const mutation = useWorkflowMutation<ApprovalRequestDto>();
  const [comment, setComment] = useState("");
  const [acknowledged, setAcknowledged] = useState(false);
  const [warned, setWarned] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rejecting = decision === "reject";
  const lastLevel = request.currentLevel === request.levels.length;
  const close = (open: boolean) => {
    if (!open) {
      setComment("");
      setAcknowledged(false);
      setWarned(false);
      setError(null);
    }
    onOpenChange(open);
  };
  return (
    <Dialog open={decision !== null} onOpenChange={close}>
      <DialogContent>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (rejecting && comment.trim() === "") return setError("Say why it is rejected");
            mutation.mutate(
              {
                path: `/approvals/requests/${request.id}/${rejecting ? "reject" : "approve"}`,
                body: rejecting
                  ? { comment: comment.trim() }
                  : { comment: comment.trim() || null, acknowledgeWarnings: acknowledged },
              },
              {
                onSuccess: (result) => {
                  toast.success(decidedText(request, rejecting, result));
                  close(false);
                },
                onError: (failure) => {
                  if (
                    failure instanceof ApiError &&
                    failure.rule === "PO_WARNINGS_UNACKNOWLEDGED"
                  ) {
                    setWarned(true);
                    return setError(failure.message);
                  }
                  setError(decisionError(failure));
                },
              },
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {rejecting ? "Reject" : "Approve"} {request.summary}?
            </DialogTitle>
            <DialogDescription>
              {rejecting ? REJECT_HINT : approveHint(lastLevel)}
            </DialogDescription>
          </DialogHeader>
          <p className="flex items-baseline justify-between gap-2 rounded-md border p-3 text-sm">
            <span className="text-muted-foreground">
              {WORKFLOW_DOC_TYPE_LABELS[request.docType]}
            </span>
            <Money value={paisa(request.amountPaisa)} className="text-base font-semibold" />
          </p>
          <Field
            id="decision-comment"
            label={rejecting ? "Reason" : "Comment"}
            required={rejecting}
            hint={rejecting ? undefined : "Optional; shown on the request and the document."}
          >
            <Textarea
              id="decision-comment"
              value={comment}
              maxLength={500}
              onChange={(event) => {
                setComment(event.target.value);
                setError(null);
              }}
            />
          </Field>
          {warned ? (
            <div className="flex items-start gap-2 rounded-md border border-warning/50 bg-warning-soft p-3">
              <Checkbox
                id="decision-acknowledge"
                checked={acknowledged}
                onCheckedChange={(value) => setAcknowledged(value === true)}
              />
              <Label htmlFor="decision-acknowledge" className="text-sm leading-snug font-normal">
                Some lines are below the supplier’s minimum order or not in whole packs. I have
                checked them and approve these quantities.
              </Label>
            </div>
          ) : null}
          {error ? (
            <p role="alert" className="text-sm font-medium text-destructive-strong">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => close(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant={rejecting ? "destructive" : "default"}
              disabled={mutation.isPending}
            >
              {rejecting ? "Reject" : "Approve"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** The audit entity type of each governed document (stock adjustments are `adjustment`). */
const DOC_ENTITY: Readonly<Record<WorkflowDocType, string>> = {
  purchase_order: "purchase_order",
  stock_adjustment: "adjustment",
  requisition: "requisition",
  payment_batch: "payment_batch",
};

/** WFL-01…03: one approval request — its levels, the decisions so far and the document. */
export function ApprovalRequestPage({ id }: { id: string }) {
  const [decision, setDecision] = useState<"approve" | "reject" | null>(null);
  const item = useQuery({
    queryKey: workflowKeys.item("request", id),
    queryFn: () => api.get<ApprovalRequestDto>(`/approvals/requests/${id}`),
  });
  const crumbs = [{ label: "Approval requests", href: "/approvals/requests" }];
  if (item.isPending || item.isError)
    return (
      <>
        <PageHeader title="Approval request" breadcrumbs={crumbs} />
        {item.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={item.error} onRetry={() => void item.refetch()} />
        )}
      </>
    );
  const data = item.data;
  const deciding = data.status === "pending" && data.canDecide;
  return (
    <>
      <DocumentPage
        title={`${WORKFLOW_DOC_TYPE_LABELS[data.docType]} · ${data.summary}`}
        breadcrumbs={[...crumbs, { label: data.summary }]}
        status={<RequestStatusBadge status={data.status} />}
        facts={[
          { label: "Amount", value: <Money value={paisa(data.amountPaisa)} /> },
          { label: "Stage", value: progressText(data) },
          { label: "Branch", value: data.branch.code },
          { label: "Rule", value: data.rule.name },
        ]}
        primaryAction={
          deciding ? (
            <Button onClick={() => setDecision("approve")}>
              <CheckCircle2 aria-hidden />
              Approve
            </Button>
          ) : undefined
        }
        actions={[
          ...(deciding
            ? [
                {
                  label: "Reject",
                  icon: XCircle,
                  destructive: true,
                  onSelect: () => setDecision("reject"),
                },
              ]
            : []),
        ]}
        tabs={[
          {
            value: "levels",
            label: "Levels",
            content: (
              <div className="flex flex-col gap-4">
                {data.status === "pending" && !data.canDecide ? (
                  <Alert tone="info" title="Not your decision now">
                    {progressText(data)} decides next. You may decide only at a level you approve,
                    and not on what you asked for.
                  </Alert>
                ) : null}
                <RequestLevels request={data} />
                <p className="text-sm">
                  <Link
                    href={workflowDocLink(data.docType, data.refId)}
                    className="inline-flex items-center gap-1 underline underline-offset-2"
                  >
                    Open the {WORKFLOW_DOC_TYPE_LABELS[data.docType].toLowerCase()}
                    <ArrowUpRight aria-hidden className="size-4" />
                  </Link>
                </p>
                <p className="text-xs text-muted-foreground">
                  Asked by {data.requestedBy.name}, {formatDateTime(data.requestedAt)}
                  {data.decidedAt ? ` · decided ${formatDateTime(data.decidedAt)}` : ""}
                </p>
              </div>
            ),
          },
          { value: "decisions", label: "Decisions", content: <RequestSteps request={data} /> },
        ]}
        timeline={{ entityType: DOC_ENTITY[data.docType], entityId: data.refId }}
      />
      <DecisionDialog
        request={data}
        decision={decision}
        onOpenChange={(open) => (open ? undefined : setDecision(null))}
      />
    </>
  );
}

/** Requests shown on a document page (the newest first; a re-submitted document has several). */
const DOCUMENT_REQUESTS = 5;

/**
 * WFL-01…03 on the document page: the approval the document waits for, level by level, with
 * Approve/Reject for whoever decides now. Nothing shows when no rule applied.
 */
export function DocumentApprovalPanel({
  docType,
  refId,
}: {
  docType: WorkflowDocType;
  refId: string;
}) {
  const { can } = useSession();
  const [decision, setDecision] = useState<"approve" | "reject" | null>(null);
  const headingId = useId();
  const requests = useQuery({
    queryKey: workflowKeys.list("requests", { refId, docType }),
    queryFn: () =>
      api.list<ApprovalRequestDto>("/approvals/requests", {
        query: { refId, docType, sort: "-requestedAt", pageSize: DOCUMENT_REQUESTS },
      }),
    enabled: can("approval.view"),
  });
  const latest = requests.data?.data[0];
  if (!can("approval.view") || requests.isPending || !latest) return null;
  return (
    <Card aria-labelledby={headingId}>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle id={headingId}>Approval · {latest.rule.name}</CardTitle>
        <RequestStatusBadge status={latest.status} />
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <RequestLevels request={latest} />
        <RequestSteps request={latest} />
        <div className="flex flex-wrap items-center gap-2">
          {latest.status === "pending" && latest.canDecide ? (
            <>
              <Button onClick={() => setDecision("approve")}>
                <CheckCircle2 aria-hidden />
                Approve level {latest.currentLevel}
              </Button>
              <Button variant="outline" onClick={() => setDecision("reject")}>
                <XCircle aria-hidden />
                Reject
              </Button>
            </>
          ) : null}
          <Button asChild variant="ghost">
            <Link href={requestRoute(latest.id)}>Open the request</Link>
          </Button>
        </div>
      </CardContent>
      <DecisionDialog
        request={latest}
        decision={decision}
        onOpenChange={(open) => (open ? undefined : setDecision(null))}
      />
    </Card>
  );
}

/**
 * After a document's own Approve: the rule may want more levels, in which case the document comes
 * back unchanged. Tells the approver which happened.
 */
export function approvedText(documentName: string, stillWaiting: boolean): string {
  return stillWaiting
    ? `Your approval of ${documentName} is recorded; the next level must approve before it takes effect`
    : `${documentName} approved`;
}

/**
 * WFL-03 on the everyday inbox: how many rule-based approval requests wait for the caller's
 * decision now, with a link to them. Nothing shows when none do.
 */
export function WaitingRequestsNotice() {
  const { can } = useSession();
  const waiting = useQuery({
    queryKey: workflowKeys.list("requests", { mine: true, status: "pending", count: true }),
    queryFn: () =>
      api.list<ApprovalRequestDto>("/approvals/requests", {
        query: { mine: "true", status: "pending", pageSize: 1 },
      }),
    enabled: can("approval.view"),
  });
  const total = waiting.data?.meta.total ?? 0;
  if (total === 0) return null;
  return (
    <Alert
      tone="warning"
      title={`${String(total)} approval ${total === 1 ? "request waits" : "requests wait"} for your level`}
    >
      <Link
        href="/approvals/requests?mine=true&status=pending"
        className="underline underline-offset-2"
      >
        Open the approval requests
      </Link>
    </Alert>
  );
}

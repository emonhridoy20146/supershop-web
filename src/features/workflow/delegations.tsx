"use client";

import {
  businessDateOf,
  uuidv7,
  WORKFLOW_DOC_TYPE_LABELS,
  WORKFLOW_DOC_TYPES,
  type DelegationDto,
  type WorkflowDocType,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus, UserRoundCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { describedBy, Field } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { CheckboxList, SelectControl } from "@/features/settings/form-controls";
import { errorMessage } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { formatDate } from "@/lib/format";
import { useWorkflowMutation, workflowKeys } from "./api";
import { DELEGATION_STATE, delegationState } from "./model";
import { canFindPeople, PersonPicker, type PersonRef } from "./people";
import { fieldErrorsOf } from "./rules";

const docTypesText = (docTypes: readonly WorkflowDocType[]) =>
  docTypes.length === 0
    ? "Every document"
    : docTypes.map((docType) => WORKFLOW_DOC_TYPE_LABELS[docType]).join(", ");

/** WFL-04: approvals handed to a colleague for a period (leave, travel). */
export function DelegationsList() {
  const { can } = useSession();
  const [today] = useState(() => businessDateOf(new Date()));
  const [creating, setCreating] = useState(false);
  const [cancelling, setCancelling] = useState<DelegationDto | null>(null);
  const mutation = useWorkflowMutation<DelegationDto>();
  const manager = can("approval_rule.manage");
  const screen = useListScreen<DelegationDto>({
    screen: "approvals.delegations",
    path: "/approvals/delegations",
    queryKey: (query) => workflowKeys.list("delegations", query),
    sort: "-fromDate",
    filters: { scope: "mine", active: "" },
  });
  const { state, update } = screen;
  const columns: ColumnDef<DelegationDto>[] = [
    {
      id: "from",
      header: "Approvals of",
      cell: ({ row }) => <span className="font-medium">{row.original.from.name}</span>,
      meta: { label: "Approvals of", csv: (row) => row.from.name },
    },
    {
      id: "to",
      header: "Given to",
      cell: ({ row }) => row.original.to.name,
      meta: { label: "Given to", csv: (row) => row.to.name },
    },
    {
      id: "fromDate",
      header: "Period",
      cell: ({ row }) =>
        `${formatDate(row.original.fromDate)} – ${formatDate(row.original.toDate)}`,
      meta: {
        label: "Period",
        sortField: "fromDate",
        csv: (row) => `${row.fromDate} to ${row.toDate}`,
      },
    },
    {
      id: "docTypes",
      header: "Documents",
      cell: ({ row }) => <span className="text-sm">{docTypesText(row.original.docTypes)}</span>,
      meta: { label: "Documents", lowPriority: true, csv: (row) => docTypesText(row.docTypes) },
    },
    {
      id: "state",
      header: "Status",
      cell: ({ row }) => {
        const shown = DELEGATION_STATE[delegationState(row.original, today)];
        return <Badge tone={shown.tone}>{shown.label}</Badge>;
      },
      meta: { label: "Status", csv: (row) => DELEGATION_STATE[delegationState(row, today)].label },
    },
    {
      id: "actions",
      header: "",
      cell: ({ row }) =>
        can("delegation.manage") && !row.original.cancelledAt && row.original.toDate >= today ? (
          <Button variant="ghost" size="sm" onClick={() => setCancelling(row.original)}>
            End
          </Button>
        ) : null,
      meta: { label: "Actions" },
    },
  ];
  return (
    <>
      <PageHeader
        title="Delegations"
        description="Hand your approvals to a colleague while you are away. They decide in your place, and each decision records that it was for you."
        actions={
          can("delegation.manage")
            ? [{ label: "Delegate approvals", icon: Plus, onSelect: () => setCreating(true) }]
            : []
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(row) => row.id}
        caption="Delegations"
        exportName="delegations"
        toolbar={
          <FilterBar
            filters={[
              ...(manager
                ? [
                    {
                      key: "scope",
                      label: "Whose",
                      value: state.filters.scope ?? "mine",
                      options: [
                        { value: "mine", label: "Mine (given or received)" },
                        { value: "all", label: "Everyone's" },
                      ],
                      onChange: (scope: string) => update({ scope }),
                    },
                  ]
                : []),
              {
                key: "active",
                label: "In force",
                value: state.filters.active ?? "",
                options: [
                  { value: "", label: "Any" },
                  { value: "true", label: "In force today" },
                  { value: "false", label: "Not in force" },
                ],
                onChange: (active) => update({ active }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(row) => {
          const shown = DELEGATION_STATE[delegationState(row, today)];
          return (
            <div className="flex flex-col gap-1">
              <div className="flex items-start justify-between gap-2">
                <span className="font-medium">
                  {row.from.name} → {row.to.name}
                </span>
                <Badge tone={shown.tone}>{shown.label}</Badge>
              </div>
              <span className="text-sm">
                {formatDate(row.fromDate)} – {formatDate(row.toDate)}
              </span>
              <span className="text-sm text-muted-foreground">{docTypesText(row.docTypes)}</span>
              {can("delegation.manage") && !row.cancelledAt && row.toDate >= today ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="self-start"
                  onClick={() => setCancelling(row)}
                >
                  End delegation
                </Button>
              ) : null}
            </div>
          );
        }}
        empty={
          <EmptyState
            icon={UserRoundCheck}
            title={screen.filtered ? "No delegations match" : "No delegations"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Delegate before going on leave so documents are not held up."
            }
          />
        }
      />
      <DelegationDialog
        open={creating}
        onOpenChange={setCreating}
        today={today}
        manager={manager}
      />
      <ConfirmDialog
        open={cancelling !== null}
        onOpenChange={(open) => (open ? undefined : setCancelling(null))}
        title="End this delegation?"
        description={
          cancelling
            ? `${cancelling.to.name} stops deciding for ${cancelling.from.name} from now. Decisions already made stand.`
            : undefined
        }
        confirmLabel="End delegation"
        destructive
        pending={mutation.isPending}
        onConfirm={() => {
          if (!cancelling) return;
          mutation.mutate(
            { path: `/approvals/delegations/${cancelling.id}/cancel` },
            {
              onSuccess: () => {
                toast.success("Delegation ended");
                setCancelling(null);
              },
              onError: (failure) => toast.error(errorMessage(failure)),
            },
          );
        }}
      />
    </>
  );
}

function DelegationDialog({
  open,
  onOpenChange,
  today,
  manager,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  today: string;
  manager: boolean;
}) {
  const { can } = useSession();
  const mutation = useWorkflowMutation<DelegationDto>();
  const [id, setId] = useState(uuidv7);
  const [whose, setWhose] = useState<"me" | "other">("me");
  const [from, setFrom] = useState<PersonRef | null>(null);
  const [to, setTo] = useState<PersonRef | null>(null);
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);
  const [docTypes, setDocTypes] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const close = (next: boolean) => {
    if (!next) {
      setId(uuidv7());
      setWhose("me");
      setFrom(null);
      setTo(null);
      setFromDate(today);
      setToDate(today);
      setDocTypes([]);
      setReason("");
      setErrors({});
    }
    onOpenChange(next);
  };
  const submit = () => {
    const problems: Record<string, string> = {
      ...(to ? {} : { toUserId: "Choose who decides for you" }),
      ...(whose === "other" && !from ? { fromUserId: "Choose whose approvals these are" } : {}),
      ...(toDate < fromDate ? { toDate: "The last day is before the first" } : {}),
    };
    if (Object.keys(problems).length > 0) return setErrors(problems);
    mutation.mutate(
      {
        path: "/approvals/delegations",
        body: {
          id,
          fromUserId: whose === "other" ? (from?.id ?? null) : null,
          toUserId: to?.id,
          fromDate,
          toDate,
          docTypes,
          reason: reason.trim() || null,
        },
      },
      {
        onSuccess: (saved) => {
          toast.success(
            `${saved.to.name} decides for ${saved.from.name} until ${formatDate(saved.toDate)}`,
          );
          close(false);
        },
        onError: (failure) => {
          const fields = fieldErrorsOf(failure);
          setErrors(Object.keys(fields).length > 0 ? fields : { form: errorMessage(failure) });
        },
      },
    );
  };
  const error = (key: string) => errors[key] || undefined;
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>Delegate approvals</DialogTitle>
            <DialogDescription>
              The person you choose may approve or reject what waits for you during these days.
            </DialogDescription>
          </DialogHeader>
          {manager ? (
            <Field id="delegation-whose" label="Whose approvals">
              <SelectControl
                id="delegation-whose"
                value={whose}
                onChange={(value) => setWhose(value === "other" ? "other" : "me")}
                options={[
                  { value: "me", label: "Mine" },
                  { value: "other", label: "Someone else's" },
                ]}
                placeholder="Choose"
              />
            </Field>
          ) : null}
          {whose === "other" ? (
            <Field id="delegation-from" label="Approvals of" required error={error("fromUserId")}>
              <PersonPicker
                id="delegation-from"
                value={from}
                onChange={setFrom}
                invalid={Boolean(error("fromUserId"))}
              />
            </Field>
          ) : null}
          <Field
            id="delegation-to"
            label="Decides instead"
            required
            error={error("toUserId")}
            hint={
              canFindPeople(can)
                ? undefined
                : "Finding people needs the “View approvals” permission."
            }
          >
            <PersonPicker
              id="delegation-to"
              value={to}
              onChange={setTo}
              invalid={Boolean(error("toUserId"))}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="delegation-fromDate" label="First day" required error={error("fromDate")}>
              <Input
                {...describedBy("delegation-fromDate", error("fromDate"))}
                type="date"
                value={fromDate}
                min={today}
                onChange={(event) => setFromDate(event.target.value)}
              />
            </Field>
            <Field id="delegation-toDate" label="Last day" required error={error("toDate")}>
              <Input
                {...describedBy("delegation-toDate", error("toDate"))}
                type="date"
                value={toDate}
                min={fromDate}
                onChange={(event) => setToDate(event.target.value)}
              />
            </Field>
          </div>
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">Documents</span>
            <span className="text-xs text-muted-foreground">None ticked: every document.</span>
            <CheckboxList
              id="delegation-docTypes"
              legend="Documents delegated"
              options={WORKFLOW_DOC_TYPES.map((value) => ({
                value,
                label: WORKFLOW_DOC_TYPE_LABELS[value],
              }))}
              value={docTypes}
              onChange={setDocTypes}
            />
          </div>
          <Field id="delegation-reason" label="Reason" hint="Optional, e.g. annual leave.">
            <Textarea
              id="delegation-reason"
              value={reason}
              maxLength={300}
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
          {errors.form ? (
            <p role="alert" className="text-sm font-medium text-destructive-strong">
              {errors.form}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => close(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              Delegate
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

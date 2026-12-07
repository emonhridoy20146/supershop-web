"use client";

import {
  MAX_APPROVAL_LEVELS,
  uuidv7,
  WORKFLOW_DOC_TYPE_LABELS,
  WORKFLOW_DOC_TYPES,
  type ApprovalRuleDto,
  type SodConflictDto,
  type UserListItemDto,
  type WorkflowDocType,
  permissionInfo,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  ArrowDown,
  ArrowUp,
  GitBranch,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { describedBy, Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useSession } from "@/features/auth/session";
import { CheckboxList, SelectControl, SwitchRow } from "@/features/settings/form-controls";
import {
  errorMessage,
  STATUS_FILTER_OPTIONS,
  useAllBranches,
  useEveryRole,
} from "@/features/settings/common";
import { fetchAllPages } from "@/features/settings/api";
import { useListScreen } from "@/features/settings/list-screen";
import { api, ApiError } from "@/lib/api";
import { useWorkflowMutation, workflowKeys } from "./api";
import {
  conditionsText,
  emptyLevel,
  emptyRuleForm,
  moveLevel,
  ruleBody,
  ruleFormOf,
  ruleProblems,
  type LevelDraft,
  type RuleForm,
} from "./model";
import { PeopleField } from "./people";

/** Approver names change rarely; a minute old is fine. */
const NAMES_STALE_MS = 60_000;

const ruleRoute = (id: string) => `/approvals/rules/${id}`;

/** API field errors by path, the first message for each. */
export function fieldErrorsOf(failure: unknown): Record<string, string> {
  if (!(failure instanceof ApiError)) return {};
  return failure.fieldErrors.reduce<Record<string, string>>(
    (fields, issue) => (issue.path in fields ? fields : { ...fields, [issue.path]: issue.message }),
    {},
  );
}

function useBranchCodes(): (id: string) => string {
  const branches = useAllBranches("all");
  const codes = new Map((branches.data ?? []).map((branch) => [branch.id, branch.code]));
  return (id) => codes.get(id) ?? "a branch";
}

/** WFL-01: the approval rules, highest priority first (the first that applies decides). */
export function ApprovalRulesList() {
  const router = useRouter();
  const branchCode = useBranchCodes();
  const screen = useListScreen<ApprovalRuleDto>({
    screen: "approvals.rules",
    path: "/approvals/rules",
    queryKey: (query) => workflowKeys.list("rules", query),
    sort: "-priority",
    filters: { docType: "", active: "active" },
  });
  const { state, update } = screen;
  const columns: ColumnDef<ApprovalRuleDto>[] = [
    {
      id: "name",
      header: "Rule",
      cell: ({ row }) => (
        <Link href={ruleRoute(row.original.id)} className="flex min-w-40 flex-col hover:underline">
          <span className="font-medium">{row.original.name}</span>
          <span className="text-xs text-muted-foreground">
            {WORKFLOW_DOC_TYPE_LABELS[row.original.docType]}
          </span>
        </Link>
      ),
      meta: { label: "Rule", sortField: "name", csv: (row) => row.name },
    },
    {
      id: "conditions",
      header: "Applies to",
      cell: ({ row }) => (
        <span className="text-sm">{conditionsText(row.original, branchCode)}</span>
      ),
      meta: { label: "Applies to", csv: (row) => conditionsText(row, branchCode) },
    },
    {
      id: "levels",
      header: "Levels",
      cell: ({ row }) => row.original.levels.map((level) => level.name).join(" → "),
      meta: {
        label: "Levels",
        lowPriority: true,
        csv: (row) => row.levels.map((level) => level.name).join(" > "),
      },
    },
    {
      id: "priority",
      header: "Priority",
      cell: ({ row }) => <span className="tabular-nums">{row.original.priority}</span>,
      meta: {
        label: "Priority",
        align: "right",
        sortField: "priority",
        csv: (row) => String(row.priority),
      },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) =>
        row.original.isActive ? <Badge tone="success">Active</Badge> : <Badge>Inactive</Badge>,
      meta: { label: "Status", csv: (row) => (row.isActive ? "Active" : "Inactive") },
    },
  ];
  return (
    <>
      <PageHeader
        title="Approval rules"
        description="Which purchase orders, stock adjustments, requisitions and payment batches need approval, and by whom, level by level. The highest-priority active rule that applies decides."
        actions={[
          { label: "New rule", icon: Plus, onSelect: () => router.push("/approvals/rules/new") },
        ]}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(row) => row.id}
        onOpen={(row) => router.push(ruleRoute(row.id))}
        caption="Approval rules"
        exportName="approval-rules"
        toolbar={
          <FilterBar
            search={{ value: state.q, onChange: (q) => update({ q }), placeholder: "Rule name" }}
            filters={[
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
                key: "active",
                label: "Status",
                value: state.filters.active ?? "active",
                options: STATUS_FILTER_OPTIONS,
                onChange: (active) => update({ active }),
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
              <span className="font-medium">{row.name}</span>
              {row.isActive ? <Badge tone="success">Active</Badge> : <Badge>Inactive</Badge>}
            </div>
            <span className="text-sm text-muted-foreground">
              {WORKFLOW_DOC_TYPE_LABELS[row.docType]} · priority {row.priority}
            </span>
            <span className="text-sm">{conditionsText(row, branchCode)}</span>
            <span className="text-sm">{row.levels.map((level) => level.name).join(" → ")}</span>
          </div>
        )}
        empty={
          <EmptyState
            icon={GitBranch}
            title={screen.filtered ? "No rules match" : "No approval rules yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Without a rule, each document is approved once by anyone with its approve permission."
            }
            action={
              screen.filtered ? undefined : (
                <Button onClick={() => router.push("/approvals/rules/new")}>
                  <Plus aria-hidden />
                  New rule
                </Button>
              )
            }
          />
        }
      />
    </>
  );
}

/** Named approvers' names by id (the rule stores ids); needs `user.view`. */
function useUserNames(ids: readonly string[]) {
  const { can } = useSession();
  return useQuery({
    queryKey: ["users", "every", "names"],
    queryFn: async () =>
      new Map(
        (await fetchAllPages<UserListItemDto>("/users", { status: "all", sort: "name" })).map(
          (user) => [user.id, user.name],
        ),
      ),
    enabled: can("user.view") && ids.length > 0,
    staleTime: NAMES_STALE_MS,
  });
}

/** WFL-01…03: edit one approval rule (or a new one). */
export function ApprovalRuleEditor({ id }: { id?: string }) {
  const rule = useQuery({
    queryKey: workflowKeys.item("rule", id ?? ""),
    queryFn: () => api.get<ApprovalRuleDto>(`/approvals/rules/${id ?? ""}`),
    enabled: id !== undefined,
  });
  const userIds = rule.data?.levels.flatMap((level) => level.approverUserIds) ?? [];
  const names = useUserNames(userIds);
  const crumbs = [{ label: "Approval rules", href: "/approvals/rules" }];
  if (id === undefined) return <RuleFormScreen crumbs={crumbs} />;
  const waitingNames = userIds.length > 0 && names.isPending && names.fetchStatus !== "idle";
  if (rule.isPending || rule.isError || waitingNames)
    return (
      <>
        <PageHeader title="Approval rule" breadcrumbs={crumbs} />
        {rule.isError ? (
          <ErrorState error={rule.error} onRetry={() => void rule.refetch()} />
        ) : (
          <PageSkeleton />
        )}
      </>
    );
  return (
    <RuleFormScreen key={rule.data.updatedAt} crumbs={crumbs} rule={rule.data} names={names.data} />
  );
}

function RuleFormScreen({
  crumbs,
  rule,
  names,
}: {
  crumbs: { label: string; href: string }[];
  rule?: ApprovalRuleDto;
  names?: ReadonlyMap<string, string>;
}) {
  const router = useRouter();
  const branches = useAllBranches("active");
  const roles = useEveryRole("active");
  const mutation = useWorkflowMutation<ApprovalRuleDto>();
  const [newId] = useState(uuidv7);
  const [initial] = useState<RuleForm>(() => (rule ? ruleFormOf(rule, names) : emptyRuleForm()));
  const [form, setForm] = useState<RuleForm>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (patch: Partial<RuleForm>) => setForm((current) => ({ ...current, ...patch }));
  const setLevel = (index: number, patch: Partial<LevelDraft>) =>
    set({
      levels: form.levels.map((level, at) => (at === index ? { ...level, ...patch } : level)),
    });
  const roleOptions = (roles.data ?? []).map((role) => ({ value: role.id, label: role.name }));
  const branchOptions = (branches.data ?? []).map((branch) => ({
    value: branch.id,
    label: `${branch.code} · ${branch.name}`,
  }));
  const title = rule ? rule.name : "New approval rule";
  const error = (key: string) => errors[key] || undefined;
  return (
    <>
      <PageHeader title={title} breadcrumbs={[...crumbs, { label: rule ? rule.name : "New" }]} />
      <FormLayout
        dirty={JSON.stringify(form) !== JSON.stringify(initial)}
        pending={mutation.isPending}
        submitLabel={rule ? "Save rule" : "Create rule"}
        onCancel={() => router.push("/approvals/rules")}
        error={<FormError message={errors.form || null} />}
        stickyActions
        onSubmit={(event) => {
          event.preventDefault();
          const problems = ruleProblems(form);
          if (Object.keys(problems).length > 0) return setErrors(problems);
          setErrors({});
          const body = ruleBody(form);
          mutation.mutate(
            rule
              ? { method: "patch", path: `/approvals/rules/${rule.id}`, body }
              : { path: "/approvals/rules", body: { id: newId, ...body } },
            {
              onSuccess: (saved) => {
                toast.success(`Rule “${saved.name}” saved`);
                router.push("/approvals/rules");
              },
              onError: (failure) => {
                const fields = fieldErrorsOf(failure);
                setErrors(
                  Object.keys(fields).length > 0 ? fields : { form: errorMessage(failure) },
                );
              },
            },
          );
        }}
      >
        <FormSection
          title="Rule"
          description="Rules are checked from the highest priority down; the first active one that applies decides."
        >
          <Field id="rule-name" label="Name" required error={error("name")}>
            <Input
              {...describedBy("rule-name", error("name"))}
              value={form.name}
              maxLength={120}
              onChange={(event) => set({ name: event.target.value })}
            />
          </Field>
          <Field id="rule-docType" label="Document" required>
            <SelectControl
              id="rule-docType"
              value={form.docType}
              onChange={(value) => set({ docType: value as WorkflowDocType })}
              options={WORKFLOW_DOC_TYPES.map((value) => ({
                value,
                label: WORKFLOW_DOC_TYPE_LABELS[value],
              }))}
              placeholder="Choose the document"
            />
          </Field>
          <Field
            id="rule-priority"
            label="Priority"
            required
            hint="0 to 1000; higher is checked first."
            error={error("priority")}
          >
            <Input
              {...describedBy("rule-priority", error("priority"))}
              value={form.priority}
              inputMode="numeric"
              className="tabular-nums"
              onChange={(event) => set({ priority: event.target.value })}
            />
          </Field>
          <SwitchRow
            id="rule-active"
            label="Active"
            description="An inactive rule is kept but never applies."
            checked={form.isActive}
            onCheckedChange={(isActive) => set({ isActive })}
          />
        </FormSection>
        <FormSection
          title="When it applies"
          description="Leave a condition empty to ignore it. Every condition given must hold."
        >
          <Field id="rule-min" label="Amount from" error={error("conditions.minAmountPaisa")}>
            <MoneyInput
              id="rule-min"
              value={form.minAmount}
              onChange={(minAmount) => set({ minAmount })}
            />
          </Field>
          <Field id="rule-max" label="Amount up to" error={error("conditions.maxAmountPaisa")}>
            <MoneyInput
              id="rule-max"
              value={form.maxAmount}
              onChange={(maxAmount) => set({ maxAmount })}
            />
          </Field>
          {form.docType === "stock_adjustment" ? (
            <Field
              id="rule-variance"
              label="Change of at least (%)"
              hint="Of the stock held before the adjustment."
              error={error("conditions.minVarianceBp")}
            >
              <Input
                {...describedBy("rule-variance", error("conditions.minVarianceBp"))}
                value={form.minVariance}
                inputMode="decimal"
                onChange={(event) => set({ minVariance: event.target.value })}
              />
            </Field>
          ) : null}
          {form.docType === "purchase_order" ? (
            <Field
              id="rule-margin"
              label="A line's margin at most (%)"
              hint="At the current selling price; a line sold below cost always matches."
              error={error("conditions.maxMarginBp")}
            >
              <Input
                {...describedBy("rule-margin", error("conditions.maxMarginBp"))}
                value={form.maxMargin}
                inputMode="decimal"
                onChange={(event) => set({ maxMargin: event.target.value })}
              />
            </Field>
          ) : null}
          <div className="flex flex-col gap-2 md:col-span-2">
            <span className="text-sm font-medium">Branches</span>
            <span className="text-xs text-muted-foreground">None ticked: every branch.</span>
            <CheckboxList
              id="rule-branches"
              legend="Branches"
              columns
              options={branchOptions}
              value={form.branchIds}
              onChange={(branchIds) => set({ branchIds })}
            />
          </div>
        </FormSection>
        <FormSection
          title="Levels"
          description="Each level is approved by any one of the people or role holders named (a role holder must work at the document's branch). Nobody approves their own request or two levels of it."
        >
          <ol className="flex flex-col gap-4 md:col-span-2" aria-label="Levels">
            {form.levels.map((level, index) => (
              <LevelEditor
                key={level.key}
                index={index}
                level={level}
                count={form.levels.length}
                roleOptions={roleOptions}
                errors={errors}
                onChange={(patch) => setLevel(index, patch)}
                onMove={(by) => set({ levels: moveLevel(form.levels, index, by) })}
                onRemove={() => set({ levels: form.levels.filter((_, at) => at !== index) })}
              />
            ))}
          </ol>
          {form.levels.length < MAX_APPROVAL_LEVELS ? (
            <div className="md:col-span-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => set({ levels: [...form.levels, emptyLevel(form.levels.length)] })}
              >
                <Plus aria-hidden />
                Add level
              </Button>
            </div>
          ) : null}
          {errors.levels ? (
            <p role="alert" className="text-sm font-medium text-destructive-strong">
              {errors.levels}
            </p>
          ) : null}
        </FormSection>
      </FormLayout>
    </>
  );
}

function LevelEditor({
  index,
  level,
  count,
  roleOptions,
  errors,
  onChange,
  onMove,
  onRemove,
}: {
  index: number;
  level: LevelDraft;
  count: number;
  roleOptions: { value: string; label: string }[];
  errors: Record<string, string>;
  onChange: (patch: Partial<LevelDraft>) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const prefix = `level-${String(index)}`;
  const error = (field: string) => errors[`levels.${String(index)}.${field}`] || undefined;
  const number = index + 1;
  return (
    <li className="flex flex-col gap-4 rounded-lg border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium">Level {number}</h3>
        <div className="flex gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Move level ${String(number)} up`}
            disabled={index === 0}
            onClick={() => onMove(-1)}
          >
            <ArrowUp aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Move level ${String(number)} down`}
            disabled={index === count - 1}
            onClick={() => onMove(1)}
          >
            <ArrowDown aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Remove level ${String(number)}`}
            disabled={count === 1}
            onClick={onRemove}
          >
            <Trash2 aria-hidden />
          </Button>
        </div>
      </div>
      <Field id={`${prefix}-name`} label="Level name" required error={error("name")}>
        <Input
          {...describedBy(`${prefix}-name`, error("name"))}
          value={level.name}
          maxLength={80}
          onChange={(event) => onChange({ name: event.target.value })}
        />
      </Field>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">Roles that approve</span>
        <CheckboxList
          id={`${prefix}-roles`}
          legend={`Roles that approve level ${String(number)}`}
          columns
          options={roleOptions}
          value={level.roleIds}
          error={error("approverRoleIds")}
          onChange={(roleIds) => onChange({ roleIds })}
        />
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">People who approve</span>
        <PeopleField
          id={`${prefix}-people`}
          label={`People who approve level ${String(number)}`}
          value={level.users}
          onChange={(users) => onChange({ users })}
        />
        {error("approverRoleIds") ? (
          <p
            id={`${prefix}-roles-error`}
            role="alert"
            className="text-xs font-medium text-destructive-strong"
          >
            {error("approverRoleIds")}
          </p>
        ) : null}
      </div>
      <Field
        id={`${prefix}-hours`}
        label="Escalate after (hours)"
        hint="Optional. Without a decision by then, the roles below may also decide."
        error={error("escalateAfterHours")}
      >
        <Input
          {...describedBy(`${prefix}-hours`, error("escalateAfterHours"))}
          value={level.escalateAfterHours}
          inputMode="numeric"
          className="max-w-40 tabular-nums"
          onChange={(event) => onChange({ escalateAfterHours: event.target.value })}
        />
      </Field>
      {level.escalateAfterHours.trim() === "" ? null : (
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">Escalate to</span>
          <CheckboxList
            id={`${prefix}-escalate`}
            legend={`Escalate level ${String(number)} to`}
            columns
            options={roleOptions}
            value={level.escalateToRoleIds}
            error={error("escalateToRoleIds")}
            onChange={(escalateToRoleIds) => onChange({ escalateToRoleIds })}
          />
          {error("escalateToRoleIds") ? (
            <p role="alert" className="text-xs font-medium text-destructive-strong">
              {error("escalateToRoleIds")}
            </p>
          ) : null}
        </div>
      )}
    </li>
  );
}

/** WFL-04: people whose roles give them both sides of a duty that should be split. */
export function DutyConflicts() {
  const conflicts = useQuery({
    queryKey: workflowKeys.list("sod", {}),
    queryFn: () => api.get<SodConflictDto[]>("/approvals/sod-conflicts"),
  });
  return (
    <>
      <PageHeader
        title="Duty conflicts"
        description="Active users who can do both halves of a task that should be split between two people. They are not blocked; change their roles or keep an eye on their work."
      />
      {conflicts.isPending ? <PageSkeleton /> : null}
      {conflicts.isError ? (
        <ErrorState error={conflicts.error} onRetry={() => void conflicts.refetch()} />
      ) : null}
      {conflicts.data?.length === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title="No conflicts"
          description="Nobody holds both sides of a duty that should be split."
        />
      ) : null}
      {conflicts.data && conflicts.data.length > 0 ? (
        <>
          <Alert
            tone="warning"
            title={`${String(conflicts.data.length)} ${conflicts.data.length === 1 ? "person holds" : "people hold"} conflicting permissions`}
          >
            Open a person to change their roles.
          </Alert>
          <div className="mt-4 overflow-x-auto rounded-lg border">
            <Table>
              <caption className="sr-only">Duty conflicts</caption>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Person</TableHead>
                  <TableHead>Roles</TableHead>
                  <TableHead>Can both</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {conflicts.data.map((row) => (
                  <TableRow key={row.user.id}>
                    <TableCell className="align-top">
                      <Link
                        href={`/settings/users/${row.user.id}`}
                        className="flex min-w-32 flex-col hover:underline"
                      >
                        <span className="font-medium">{row.user.name}</span>
                        <span className="font-mono text-xs text-muted-foreground">
                          {row.user.username}
                        </span>
                      </Link>
                    </TableCell>
                    <TableCell className="align-top text-sm">{row.roles.join(", ")}</TableCell>
                    <TableCell>
                      <ul className="flex min-w-56 flex-col gap-1 text-sm">
                        {row.conflicts.map((pair) => (
                          <li key={`${pair.a}-${pair.b}`} className="flex flex-col">
                            <span className="flex items-center gap-1 font-medium">
                              <ShieldAlert aria-hidden className="size-4 text-warning-strong" />
                              {pair.reason}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {permissionInfo(pair.a).label} + {permissionInfo(pair.b).label}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      ) : null}
    </>
  );
}

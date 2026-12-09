"use client";

import {
  formatBdPhone,
  SEGMENT_CONDITION_LABELS,
  uuidv7,
  type CustomerDto,
  type PromotionDto,
  type SegmentConditionType,
  type SegmentCouponsResultDto,
  type SegmentDto,
  type SegmentMemberDto,
  type SegmentPreviewDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Pencil, Plus, RefreshCw, Target, TicketPercent, Trash2, UsersRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { EntityPicker } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { describedBy, Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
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
import { errorMessage, fieldErrorsOf, STATUS_FILTER_OPTIONS } from "@/features/settings/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { segmentKeys, useConditionChoices, useSegment, useSegmentMutation } from "./api";
import { ConditionCard } from "./conditions";
import {
  couponBody,
  couponProblems,
  emptyCouponForm,
  emptySegmentForm,
  hasProblems,
  newCondition,
  rulesText,
  segmentBody,
  segmentFormOf,
  segmentProblems,
  type CouponForm,
  type SegmentForm,
  type SegmentProblems,
} from "./model";

const crumbs = [
  { label: "Customers", href: "/customers" },
  { label: "Segments", href: "/customers/segments" },
];
const CONDITION_TYPES = Object.keys(SEGMENT_CONDITION_LABELS) as SegmentConditionType[];
const MAX_CONDITIONS = 20;
const MEMBERS_PAGE_SIZE = 25;
const PICKER_SIZE = 20;
const NO_PROBLEMS: SegmentProblems = { byCondition: {} };

const searchCustomers = async (q: string) =>
  (
    await api.list<CustomerDto>("/customers", {
      query: { q, status: "active", pageSize: PICKER_SIZE },
    })
  ).data;

const typeText = (segment: Pick<SegmentDto, "isDynamic">) =>
  segment.isDynamic ? "Follows the rules" : "Fixed list";

/** MKT-02: every segment with its size and when it was last counted. */
export function SegmentsList() {
  const { can } = useSession();
  const router = useRouter();
  const screen = useListScreen<SegmentDto>({
    screen: "customers.segments",
    path: "/segments",
    queryKey: (query) => segmentKeys.list(query),
    sort: "name",
    filters: { active: "active" },
  });
  const { state, update } = screen;
  const columns: ColumnDef<SegmentDto>[] = [
    {
      id: "name",
      header: "Segment",
      cell: ({ row }) => (
        <span className="flex flex-col gap-0.5">
          <Link
            href={`/customers/segments/${row.original.id}`}
            className="font-medium hover:underline"
          >
            {row.original.name}
          </Link>
          {row.original.description ? (
            <span className="line-clamp-2 text-sm text-muted-foreground">
              {row.original.description}
            </span>
          ) : null}
        </span>
      ),
      meta: { label: "Segment", sortField: "name", csv: (entry) => entry.name },
    },
    {
      id: "type",
      header: "Kind",
      cell: ({ row }) => typeText(row.original),
      meta: { label: "Kind", csv: typeText },
    },
    {
      id: "members",
      header: "Customers",
      cell: ({ row }) => row.original.members.toLocaleString("en-US"),
      meta: {
        label: "Customers",
        align: "right",
        sortField: "members",
        csv: (entry) => entry.members,
      },
    },
    {
      id: "refreshedAt",
      header: "Counted",
      cell: ({ row }) =>
        row.original.refreshedAt ? formatDateTime(row.original.refreshedAt) : "—",
      meta: {
        label: "Counted",
        sortField: "refreshedAt",
        lowPriority: true,
        csv: (entry) => entry.refreshedAt ?? "",
      },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => <StatusBadge status={row.original.isActive ? "active" : "inactive"} />,
      meta: { label: "Status", csv: (entry) => (entry.isActive ? "Active" : "Inactive") },
    },
  ];
  return (
    <>
      <PageHeader
        title="Segments"
        description="Groups of customers by what they buy, how often and where, for campaigns and personal coupons. Rule-based segments are re-counted every night."
        primaryAction={
          can("segment.manage") ? (
            <Button asChild>
              <Link href="/customers/segments/new">
                <Plus aria-hidden />
                New segment
              </Link>
            </Button>
          ) : undefined
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(entry) => entry.id}
        caption="Segments"
        exportName="segments"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search segments",
            }}
            filters={[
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
        onOpen={(entry) => router.push(`/customers/segments/${entry.id}`)}
        renderCard={(entry) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{entry.name}</span>
              <StatusBadge status={entry.isActive ? "active" : "inactive"} />
            </div>
            <span className="text-sm text-muted-foreground">
              {typeText(entry)} · {entry.members.toLocaleString("en-US")} customers
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Target}
            title={screen.filtered ? "No segments match" : "No segments yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Build one from rules — say, customers who have not visited for 60 days — or keep a fixed list."
            }
          />
        }
      />
    </>
  );
}

/** The live count and a sample of who the rules pick now. */
function Preview({ form }: { form: SegmentForm }) {
  const [asked, setAsked] = useState<SegmentForm["rules"] | null>(null);
  const preview = useQuery({
    queryKey: segmentKeys.preview(asked ?? {}),
    queryFn: () => api.post<SegmentPreviewDto>("/segments/preview", { rules: asked }),
    enabled: asked !== null,
  });
  const stale = asked !== null && JSON.stringify(asked) !== JSON.stringify(form.rules);
  const ready =
    form.rules.conditions.length > 0 && !hasProblems({ ...segmentProblems(form), name: undefined });
  return (
    <section className="flex flex-col gap-3 rounded-lg border p-4" aria-labelledby="seg-preview">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="seg-preview" className="text-base font-semibold">
          Who it picks
        </h2>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!ready}
          onClick={() => setAsked(form.rules)}
        >
          <RefreshCw aria-hidden />
          {asked ? "Count again" : "Count customers"}
        </Button>
      </div>
      {!asked ? (
        <p className="text-sm text-muted-foreground">
          {ready
            ? "Count to see how many customers the rules pick."
            : "Add a complete condition to count."}
        </p>
      ) : preview.isPending ? (
        <PageSkeleton rows={2} />
      ) : preview.isError ? (
        <ErrorState error={preview.error} onRetry={() => void preview.refetch()} />
      ) : (
        <div className="flex flex-col gap-2" aria-live="polite">
          <p className="text-sm">
            <span className="text-2xl font-semibold tabular-nums">
              {preview.data.count.toLocaleString("en-US")}
            </span>{" "}
            customers{stale ? " (before your latest change)" : ""}
          </p>
          {preview.data.sample.length > 0 ? (
            <ul className="flex flex-col gap-1 text-sm" aria-label="Some of them">
              {preview.data.sample.map((member) => (
                <li key={member.customerId} className="flex flex-wrap gap-x-2">
                  <span className="font-medium">{member.name}</span>
                  <span className="font-mono text-muted-foreground">{member.code}</span>
                  {member.tier ? <Badge tone="info">{member.tier.name}</Badge> : null}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      )}
    </section>
  );
}

function SegmentFormScreen({ segment }: { segment?: SegmentDto }) {
  const router = useRouter();
  const choices = useConditionChoices();
  const mutation = useSegmentMutation<SegmentDto>();
  const [newId] = useState(uuidv7);
  const [initial] = useState<SegmentForm>(() =>
    segment ? segmentFormOf(segment) : emptySegmentForm(),
  );
  const [form, setForm] = useState<SegmentForm>(initial);
  const [keys, setKeys] = useState<string[]>(() => initial.rules.conditions.map(() => uuidv7()));
  const [problems, setProblems] = useState<SegmentProblems>(NO_PROBLEMS);
  const [formError, setFormError] = useState<string | null>(null);
  const [adding, setAdding] = useState("");
  const set = (patch: Partial<SegmentForm>) => setForm((current) => ({ ...current, ...patch }));
  const setRules = (patch: Partial<SegmentForm["rules"]>) =>
    set({ rules: { ...form.rules, ...patch } });
  const conditions = form.rules.conditions;
  return (
    <>
      <PageHeader
        title={segment ? `Edit ${segment.name}` : "New segment"}
        breadcrumbs={[...crumbs, { label: segment ? segment.name : "New" }]}
      />
      <FormLayout
        dirty={JSON.stringify(form) !== JSON.stringify(initial)}
        pending={mutation.isPending}
        submitLabel={segment ? "Save segment" : "Create segment"}
        onCancel={() =>
          router.push(segment ? `/customers/segments/${segment.id}` : "/customers/segments")
        }
        error={<FormError message={formError} />}
        stickyActions
        onSubmit={(event) => {
          event.preventDefault();
          const found = segmentProblems(form);
          setProblems(found);
          if (hasProblems(found)) return setFormError("Check the highlighted fields");
          setFormError(null);
          mutation.mutate(
            segment
              ? { method: "patch", path: `/segments/${segment.id}`, body: segmentBody(form) }
              : { path: "/segments", body: { id: newId, ...segmentBody(form) } },
            {
              onSuccess: (saved) => {
                toast.success(
                  `${saved.name} saved · ${saved.members.toLocaleString("en-US")} customers`,
                );
                router.push(`/customers/segments/${saved.id}`);
              },
              onError: (failure) => {
                const fields = fieldErrorsOf(failure);
                setProblems({ byCondition: {}, ...(fields.name ? { name: fields.name } : {}) });
                setFormError(errorMessage(failure));
              },
            },
          );
        }}
      >
        <FormSection title="Segment">
          <Field id="seg-name" label="Name" required error={problems.name}>
            <Input
              {...describedBy("seg-name", problems.name)}
              value={form.name}
              maxLength={80}
              onChange={(event) => set({ name: event.target.value })}
            />
          </Field>
          <Field id="seg-kind" label="Kind" hint={segment ? "The kind cannot change." : undefined}>
            <SelectControl
              id="seg-kind"
              value={form.isDynamic ? "dynamic" : "static"}
              disabled={segment !== undefined}
              onChange={(value) => set({ isDynamic: value === "dynamic" })}
              options={[
                { value: "dynamic", label: "Follows the rules (re-counted nightly)" },
                { value: "static", label: "Fixed list (add customers by hand)" },
              ]}
              placeholder="Choose"
            />
          </Field>
          <Field id="seg-description" label="Description" className="md:col-span-2">
            <Textarea
              id="seg-description"
              value={form.description}
              maxLength={500}
              rows={2}
              onChange={(event) => set({ description: event.target.value })}
            />
          </Field>
          <div className="flex flex-col gap-3 md:col-span-2">
            <SwitchRow
              id="seg-consent"
              label="Only customers who allow offers"
              description="Leaves out everyone without marketing consent (CUS-07)."
              checked={form.rules.marketingConsentOnly}
              onCheckedChange={(marketingConsentOnly) => setRules({ marketingConsentOnly })}
            />
            <SwitchRow
              id="seg-active"
              label="Active"
              description="Inactive segments are not re-counted and cannot be used by campaigns."
              checked={form.isActive}
              onCheckedChange={(isActive) => set({ isActive })}
            />
          </div>
        </FormSection>
        <FormSection
          title="Rules"
          description={
            form.isDynamic
              ? "Customers who meet the rules join; those who no longer do leave at the next count."
              : "Optional for a fixed list: rules here only help you preview; members are added by hand."
          }
        >
          <div className="flex flex-col gap-4 md:col-span-2">
            {conditions.length > 1 ? (
              <Field id="seg-match" label="Customers must meet">
                <SelectControl
                  id="seg-match"
                  value={form.rules.match}
                  onChange={(value) => setRules({ match: value === "any" ? "any" : "all" })}
                  options={[
                    { value: "all", label: "Every condition" },
                    { value: "any", label: "Any one condition" },
                  ]}
                  placeholder="Choose"
                />
              </Field>
            ) : null}
            {conditions.length > 0 ? (
              <ol className="flex flex-col gap-3" aria-label="Conditions">
                {conditions.map((condition, index) => (
                  <ConditionCard
                    key={keys[index] ?? index}
                    index={index}
                    condition={condition}
                    choices={choices}
                    error={problems.byCondition[index]}
                    onChange={(next) =>
                      setRules({
                        conditions: conditions.map((entry, at) => (at === index ? next : entry)),
                      })
                    }
                    onRemove={() => {
                      setRules({ conditions: conditions.filter((_, at) => at !== index) });
                      setKeys(keys.filter((_, at) => at !== index));
                    }}
                  />
                ))}
              </ol>
            ) : null}
            {problems.conditions ? <Alert tone="destructive" title={problems.conditions} /> : null}
            {conditions.length < MAX_CONDITIONS ? (
              <div className="w-full sm:w-72">
                <SelectControl
                  id="seg-add"
                  ariaLabel="Add a condition"
                  value={adding}
                  onChange={(value) => {
                    const type = CONDITION_TYPES.find((entry) => entry === value);
                    if (!type) return;
                    setRules({ conditions: [...conditions, newCondition(type)] });
                    setKeys([...keys, uuidv7()]);
                    setAdding("");
                  }}
                  options={CONDITION_TYPES.map((type) => ({
                    value: type,
                    label: SEGMENT_CONDITION_LABELS[type],
                  }))}
                  placeholder="+ Add a condition"
                />
              </div>
            ) : null}
            <Preview form={form} />
          </div>
        </FormSection>
      </FormLayout>
    </>
  );
}

/** MKT-02: a new segment, or an existing one to edit. */
export function SegmentEditor({ id }: { id?: string }) {
  if (!id) return <SegmentFormScreen />;
  return <LoadedEditor id={id} />;
}

function LoadedEditor({ id }: { id: string }) {
  const segment = useSegment(id);
  if (segment.isPending) return <PageSkeleton />;
  if (segment.isError)
    return <ErrorState error={segment.error} onRetry={() => void segment.refetch()} />;
  return <SegmentFormScreen key={segment.data.id} segment={segment.data} />;
}

function Members({ segment }: { segment: SegmentDto }) {
  const { can } = useSession();
  const mutation = useSegmentMutation<SegmentDto>();
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  // 05 §11: one request when typing pauses, not one per key.
  const typed = useDebouncedValue(q.trim());
  const query = { q: typed || undefined, page, pageSize: MEMBERS_PAGE_SIZE, sort: "name" };
  const members = useQuery({
    queryKey: segmentKeys.members(segment.id, query),
    queryFn: () => api.list<SegmentMemberDto>(`/segments/${segment.id}/members`, { query }),
    placeholderData: (previous) => previous,
  });
  const editable = !segment.isDynamic && can("segment.manage");
  const change = (action: "add" | "remove", customer: { id: string; name: string }) =>
    mutation.mutate(
      { path: `/segments/${segment.id}/members`, body: { action, customerIds: [customer.id] } },
      {
        onSuccess: () =>
          toast.success(action === "add" ? `${customer.name} added` : `${customer.name} removed`),
        onError: (failure) => toast.error(errorMessage(failure)),
      },
    );
  const pages = Math.max(1, Math.ceil((members.data?.meta.total ?? 0) / MEMBERS_PAGE_SIZE));
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <Field id="seg-members-q" label="Find a member" className="w-full sm:w-72">
          <Input
            id="seg-members-q"
            type="search"
            value={q}
            placeholder="Name, code or phone"
            onChange={(event) => {
              setQ(event.target.value);
              setPage(1);
            }}
          />
        </Field>
        {editable ? (
          <Field id="seg-add-member" label="Add a customer" className="w-full sm:w-80">
            <EntityPicker<CustomerDto>
              id="seg-add-member"
              value={null}
              onChange={(customer) => (customer ? change("add", customer) : undefined)}
              search={searchCustomers}
              getKey={(customer) => customer.id}
              renderOption={(customer) => (
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{customer.name}</span>
                  <span className="text-xs text-muted-foreground">
                    <span className="font-mono">{customer.code}</span>
                    {customer.phone ? ` · ${formatBdPhone(customer.phone)}` : ""}
                  </span>
                </span>
              )}
              renderValue={(customer) => customer.name}
              placeholder="Search customers"
              queryKey={["customers", "segment-picker"]}
            />
          </Field>
        ) : null}
      </div>
      {members.isPending ? (
        <PageSkeleton rows={4} />
      ) : members.isError ? (
        <ErrorState error={members.error} onRetry={() => void members.refetch()} />
      ) : members.data.data.length === 0 ? (
        <EmptyState
          icon={UsersRound}
          title={q ? "No member matches" : "No customers in this segment yet"}
          description={
            segment.isDynamic
              ? "Nobody meets the rules at the last count. Count again after changing the rules."
              : "Add customers with the search above."
          }
        />
      ) : (
        <ul className="flex flex-col gap-2" aria-label="Members">
          {members.data.data.map((member) => (
            <li
              key={member.customerId}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"
            >
              <span className="flex min-w-0 flex-col gap-0.5">
                <Link
                  href={`/customers/${member.customerId}`}
                  className="font-medium hover:underline"
                >
                  {member.name}
                </Link>
                <span className="text-sm text-muted-foreground">
                  <span className="font-mono">{member.code}</span>
                  {member.phone ? ` · ${member.phone}` : ""}
                  {member.lastVisitAt
                    ? ` · last visit ${formatDate(member.lastVisitAt)}`
                    : " · no visit yet"}
                  {` · since ${formatDate(member.addedAt)}`}
                </span>
              </span>
              <span className="flex items-center gap-2">
                {member.tier ? <Badge tone="info">{member.tier.name}</Badge> : null}
                {editable ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${member.name}`}
                    disabled={mutation.isPending}
                    onClick={() => change("remove", { id: member.customerId, name: member.name })}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      )}
      {pages > 1 ? (
        <div className="flex items-center justify-end gap-2 text-sm">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            Previous
          </Button>
          <span className="tabular-nums">
            {page} / {pages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= pages}
            onClick={() => setPage(page + 1)}
          >
            Next
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function Rules({ segment }: { segment: SegmentDto }) {
  const { lookup } = useConditionChoices();
  const lines = rulesText(segment.rules, lookup);
  const about = segment.description ? (
    <p className="text-sm whitespace-pre-line text-muted-foreground">{segment.description}</p>
  ) : null;
  if (lines.length === 0)
    return (
      <EmptyState
        icon={Target}
        title="No rules"
        description="A fixed list: its members are added and removed by hand."
      />
    );
  return (
    <div className="flex flex-col gap-3">
      {about}
      <ul className="flex flex-col gap-2" aria-label="Rules">
        {lines.map((line) => (
          <li key={line} className="rounded-lg border p-3 text-sm">
            {line}
          </li>
        ))}
      </ul>
    </div>
  );
}

function CouponsDialog({ segment, onClose }: { segment: SegmentDto; onClose: () => void }) {
  const mutation = useSegmentMutation<SegmentCouponsResultDto>();
  const [batchId] = useState(uuidv7);
  const [form, setForm] = useState<CouponForm>(emptyCouponForm);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [result, setResult] = useState<SegmentCouponsResultDto | null>(null);
  const promotions = useQuery({
    queryKey: ["promotions", "coupon-only", "running"],
    queryFn: () =>
      api.list<PromotionDto>("/promotions", {
        query: { status: "running", couponOnly: true, pageSize: 100, sort: "name" },
      }),
  });
  const set = (patch: Partial<CouponForm>) => setForm((current) => ({ ...current, ...patch }));
  const submit = () => {
    const problems = couponProblems(form, batchId);
    if (Object.keys(problems).length > 0) return setErrors(problems);
    setErrors({});
    mutation.mutate(
      { path: `/segments/${segment.id}/coupons`, body: couponBody(form, batchId) },
      {
        onSuccess: (answer) => {
          setResult(answer);
          toast.success(`${answer.issued} coupons issued`);
        },
        onError: (failure) => {
          const fields = fieldErrorsOf(failure);
          const mapped = Object.fromEntries(
            Object.entries(fields).map(([path, message]) => [
              path === "minBillPaisa" ? "minBill" : path,
              message,
            ]),
          );
          setErrors(Object.keys(mapped).length > 0 ? mapped : { form: errorMessage(failure) });
        },
      },
    );
  };
  const error = (key: string) => errors[key] || undefined;
  const options = (promotions.data?.data ?? []).map((promotion) => ({
    value: promotion.id,
    label: promotion.name,
  }));
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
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
            <DialogTitle>Personal coupons for {segment.name}</DialogTitle>
            <DialogDescription>
              One coupon per member ({segment.members.toLocaleString("en-US")} now) for a running
              promotion that takes coupon codes. Issuing again only reaches members who have none.
            </DialogDescription>
          </DialogHeader>
          <Field id="coupon-promotion" label="Promotion" required error={error("promotionId")}>
            <SelectControl
              id="coupon-promotion"
              value={form.promotionId}
              onChange={(promotionId) => set({ promotionId })}
              options={options}
              placeholder={
                promotions.isPending
                  ? "Loading promotions…"
                  : options.length === 0
                    ? "No running coupon-only promotion"
                    : "Choose"
              }
              disabled={options.length === 0}
              invalid={Boolean(error("promotionId"))}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id="coupon-prefix"
              label="Code prefix"
              required
              hint="2–10 letters or digits."
              error={error("prefix")}
            >
              <Input
                {...describedBy("coupon-prefix", error("prefix"))}
                value={form.prefix}
                maxLength={10}
                autoCapitalize="characters"
                onChange={(event) => set({ prefix: event.target.value.toUpperCase() })}
              />
            </Field>
            <Field id="coupon-uses" label="Uses per coupon" error={error("maxUsesPerCoupon")}>
              <Input
                id="coupon-uses"
                type="number"
                min={1}
                max={100}
                value={form.maxUsesPerCoupon}
                onChange={(event) => set({ maxUsesPerCoupon: event.target.value })}
              />
            </Field>
          </div>
          <Field id="coupon-min" label="Minimum bill" error={error("minBill")}>
            <MoneyInput
              id="coupon-min"
              value={form.minBill}
              onChange={(minBill) => set({ minBill })}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id="coupon-from"
              label="Valid from"
              hint="Blank: from now."
              error={error("validFrom")}
            >
              <Input
                id="coupon-from"
                type="datetime-local"
                value={form.validFrom}
                onChange={(event) => set({ validFrom: event.target.value })}
              />
            </Field>
            <Field id="coupon-to" label="Valid until" required error={error("validTo")}>
              <Input
                {...describedBy("coupon-to", error("validTo"))}
                type="datetime-local"
                value={form.validTo}
                onChange={(event) => set({ validTo: event.target.value })}
              />
            </Field>
          </div>
          <FormError message={errors.form ?? null} />
          {result ? (
            <Alert tone="success" title={`${result.issued} coupons issued`}>
              {result.skipped > 0
                ? `${result.skipped} members already had one from this batch. `
                : ""}
              Members find their code in their messages if they allow offers.
            </Alert>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {result ? "Done" : "Cancel"}
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              <TicketPercent aria-hidden />
              {result ? "Issue to new members" : "Issue coupons"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** MKT-02, MKT-08: one segment — its members, its rules, and personal coupons for them. */
export function SegmentPage({ id }: { id: string }) {
  const { can } = useSession();
  const router = useRouter();
  const segment = useSegment(id);
  const refresh = useSegmentMutation<SegmentDto>();
  const [issuing, setIssuing] = useState(false);
  if (segment.isPending) return <PageSkeleton />;
  if (segment.isError)
    return <ErrorState error={segment.error} onRetry={() => void segment.refetch()} />;
  const data = segment.data;
  const canManage = can("segment.manage");
  const canIssue = can("campaign.manage") && can("coupon.manage");
  return (
    <>
      <DocumentPage
        title={data.name}
        breadcrumbs={[...crumbs, { label: data.name }]}
        status={<StatusBadge status={data.isActive ? "active" : "inactive"} />}
        facts={[
          { label: "Kind", value: typeText(data) },
          { label: "Customers", value: data.members.toLocaleString("en-US") },
          {
            label: "Counted",
            value: data.refreshedAt ? formatDateTime(data.refreshedAt) : "Not yet",
          },
          ...(data.createdBy ? [{ label: "Made by", value: data.createdBy.name }] : []),
        ]}
        primaryAction={
          canManage ? (
            <Button onClick={() => router.push(`/customers/segments/${data.id}/edit`)}>
              <Pencil aria-hidden />
              Edit
            </Button>
          ) : undefined
        }
        actions={[
          ...(canManage && data.isDynamic
            ? [
                {
                  label: "Count again now",
                  icon: RefreshCw,
                  disabled: refresh.isPending,
                  onSelect: () =>
                    refresh.mutate(
                      { path: `/segments/${data.id}/refresh`, body: {} },
                      {
                        onSuccess: (saved) =>
                          toast.success(`${saved.members.toLocaleString("en-US")} customers now`),
                        onError: (failure) => toast.error(errorMessage(failure)),
                      },
                    ),
                },
              ]
            : []),
          ...(canIssue
            ? [
                {
                  label: "Issue personal coupons",
                  icon: TicketPercent,
                  onSelect: () => setIssuing(true),
                },
              ]
            : []),
        ]}
        tabs={[
          { value: "members", label: "Members", content: <Members segment={data} /> },
          { value: "rules", label: "Rules", content: <Rules segment={data} /> },
        ]}
        timeline={{ entityType: "segment", entityId: data.id }}
      />
      {issuing ? <CouponsDialog segment={data} onClose={() => setIssuing(false)} /> : null}
    </>
  );
}

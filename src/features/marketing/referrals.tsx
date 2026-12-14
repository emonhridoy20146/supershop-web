"use client";

import {
  formatBdPhone,
  REFERRAL_STATUS_LABELS,
  REFERRAL_STATUSES,
  uuidv7,
  type CustomerDto,
  type ReferralCodeDto,
  type ReferralDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Ban, Copy, Gift, UserPlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { EntityPicker, CREATE_CUSTOMER } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { describedBy, Field, FormError } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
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
import { useSession } from "@/features/auth/session";
import { errorMessage, fieldErrorsOf } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { marketingKeys, useMarketingMutation } from "./api";
import {
  canCancelReferral,
  emptyReferralForm,
  REFERRAL_STATUS_TONES,
  referralBody,
  referralProblem,
  referralSideText,
  rewardText,
  type ReferralForm,
} from "./referral-model";

const ANY = "any";
const fromAny = (value: string) => (value === ANY ? "" : value);
const PICKER_SIZE = 20;
/** A dialog with one message line: the API's field message reads better than the generic one. */
const firstProblem = (failure: unknown) =>
  Object.values(fieldErrorsOf(failure))[0] ?? errorMessage(failure);
const CUSTOMER_REFERRALS = 50;

const searchCustomers = async (q: string) =>
  (
    await api.list<CustomerDto>("/customers", {
      query: { q, status: "active", pageSize: PICKER_SIZE },
    })
  ).data;

function ReferralStatus({ referral }: { referral: Pick<ReferralDto, "status"> }) {
  return (
    <Badge tone={REFERRAL_STATUS_TONES[referral.status]}>
      {REFERRAL_STATUS_LABELS[referral.status]}
    </Badge>
  );
}

function PersonLink({ person }: { person: ReferralDto["referrer"] }) {
  return (
    <span className="flex flex-col gap-0.5">
      <Link href={`/customers/${person.id}`} className="hover:underline">
        {person.name}
      </Link>
      <span className="font-mono text-xs text-muted-foreground">{person.code}</span>
    </span>
  );
}

function useCancelReferral() {
  const mutation = useMarketingMutation<ReferralDto>();
  const [target, setTarget] = useState<ReferralDto | null>(null);
  const dialog = (
    <ConfirmDialog
      open={target !== null}
      onOpenChange={(open) => (open ? null : setTarget(null))}
      title="Cancel this referral?"
      description={
        target
          ? `${target.referee.name} stays a customer, but neither they nor ${target.referrer.name} get points for it.`
          : undefined
      }
      confirmLabel="Cancel referral"
      destructive
      requireReason
      pending={mutation.isPending}
      onConfirm={(reason) =>
        target
          ? mutation.mutate(
              { path: `/referrals/${target.id}/cancel`, body: { reason } },
              {
                onSuccess: () => {
                  toast.success("Referral cancelled");
                  setTarget(null);
                },
                onError: (failure) => toast.error(errorMessage(failure)),
              },
            )
          : undefined
      }
    />
  );
  return { ask: setTarget, dialog };
}

/** MKT-07: every referral, its state and reward, with cancel for ones not yet rewarded. */
export function ReferralsList() {
  const router = useRouter();
  const cancel = useCancelReferral();
  const screen = useListScreen<ReferralDto>({
    screen: "marketing.referrals",
    path: "/referrals",
    queryKey: (query) => marketingKeys.list("referrals", query),
    sort: "-createdAt",
    filters: { status: "", from: "", to: "" },
  });
  const { state, update } = screen;
  const columns: ColumnDef<ReferralDto>[] = [
    {
      id: "referee",
      header: "New customer",
      cell: ({ row }) => <PersonLink person={row.original.referee} />,
      meta: { label: "New customer", csv: (entry) => entry.referee.name },
    },
    {
      id: "referrer",
      header: "Referred by",
      cell: ({ row }) => <PersonLink person={row.original.referrer} />,
      meta: { label: "Referred by", csv: (entry) => entry.referrer.name },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => (
        <span className="flex flex-col items-start gap-1">
          <ReferralStatus referral={row.original} />
          {row.original.cancelReason ? (
            <span className="text-xs text-muted-foreground">{row.original.cancelReason}</span>
          ) : null}
        </span>
      ),
      meta: { label: "Status", csv: (entry) => REFERRAL_STATUS_LABELS[entry.status] },
    },
    {
      id: "qualifyBy",
      header: "Buy by",
      cell: ({ row }) => formatDate(row.original.qualifyBy),
      meta: { label: "Buy by", lowPriority: true, csv: (entry) => entry.qualifyBy },
    },
    {
      id: "reward",
      header: "Reward",
      cell: ({ row }) => rewardText(row.original),
      meta: { label: "Reward", csv: rewardText },
    },
    {
      id: "createdAt",
      header: "Recorded",
      cell: ({ row }) => formatDateTime(row.original.createdAt),
      meta: {
        label: "Recorded",
        sortField: "createdAt",
        lowPriority: true,
        csv: (entry) => entry.createdAt,
      },
    },
    {
      id: "actions",
      header: "",
      cell: ({ row }) =>
        canCancelReferral(row.original.status) ? (
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Cancel the referral of ${row.original.referee.name}`}
            // The row opens the customer; this button must not.
            onClick={(event) => {
              event.stopPropagation();
              cancel.ask(row.original);
            }}
            onKeyDown={(event) => event.stopPropagation()}
          >
            <Ban aria-hidden />
            Cancel
          </Button>
        ) : null,
      meta: { label: "Actions", align: "right" },
    },
  ];
  return (
    <>
      <PageHeader
        title="Referrals"
        description="Customers who brought a new customer. Both get points once the new customer's purchases reach the qualifying spend (Settings › Operating rules)."
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(entry) => entry.id}
        caption="Referrals"
        exportName="referrals"
        toolbar={
          <FilterBar
            dateRange={{
              from: state.filters.from ?? "",
              to: state.filters.to ?? "",
              onChange: ({ from, to }) => update({ from, to }),
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status || ANY,
                options: [
                  { value: ANY, label: "Any status" },
                  ...REFERRAL_STATUSES.map((status) => ({
                    value: status,
                    label: REFERRAL_STATUS_LABELS[status],
                  })),
                ],
                onChange: (value) => update({ status: fromAny(value) }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        onOpen={(entry) => router.push(`/customers/${entry.referee.id}?tab=referrals`)}
        renderCard={(entry) => (
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <span className="font-medium">{entry.referee.name}</span>
              <ReferralStatus referral={entry} />
            </div>
            <span className="text-sm text-muted-foreground">
              Referred by {entry.referrer.name} · buy by {formatDate(entry.qualifyBy)}
            </span>
            {entry.status === "rewarded" ? (
              <span className="text-sm">{rewardText(entry)}</span>
            ) : null}
          </div>
        )}
        empty={
          <EmptyState
            icon={Gift}
            title={screen.filtered ? "No referrals match" : "No referrals yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "When a new customer names who sent them, record it on their customer page."
            }
          />
        }
      />
      {cancel.dialog}
    </>
  );
}

function RecordReferralDialog({
  customer,
  onClose,
}: {
  customer: { id: string; name: string };
  onClose: () => void;
}) {
  const mutation = useMarketingMutation<ReferralDto>();
  const [id] = useState(uuidv7);
  const [form, setForm] = useState<ReferralForm>(emptyReferralForm);
  const [referrer, setReferrer] = useState<CustomerDto | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const set = (patch: Partial<ReferralForm>) => setForm((current) => ({ ...current, ...patch }));
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const found = referralProblem(form, id, customer.id);
            setProblem(found);
            if (found) return;
            mutation.mutate(
              { path: "/referrals", body: referralBody(form, id, customer.id) },
              {
                onSuccess: (saved) => {
                  toast.success(`${customer.name} recorded as referred by ${saved.referrer.name}`);
                  onClose();
                },
                onError: (failure) => setProblem(firstProblem(failure)),
              },
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>Who referred {customer.name}?</DialogTitle>
            <DialogDescription>
              Only before their first purchase. Both get points once their purchases reach the
              qualifying spend.
            </DialogDescription>
          </DialogHeader>
          <Field id="ref-by" label="Find the referrer by">
            <SelectControl
              id="ref-by"
              value={form.by}
              onChange={(value) => set({ by: value === "customer" ? "customer" : "code" })}
              options={[
                { value: "code", label: "The referral code they gave" },
                { value: "customer", label: "Searching for the customer" },
              ]}
              placeholder="Choose"
            />
          </Field>
          {form.by === "code" ? (
            <Field id="ref-code" label="Referral code" required>
              <Input
                {...describedBy("ref-code", problem ?? undefined)}
                value={form.code}
                maxLength={12}
                autoCapitalize="characters"
                autoComplete="off"
                className="font-mono"
                onChange={(event) => set({ code: event.target.value.toUpperCase() })}
              />
            </Field>
          ) : (
            <Field id="ref-customer" label="Referred by" required>
              <EntityPicker<CustomerDto>
                create={CREATE_CUSTOMER}
                id="ref-customer"
                value={referrer}
                onChange={(picked) => {
                  setReferrer(picked);
                  set({ referrerId: picked?.id ?? null });
                }}
                search={searchCustomers}
                getKey={(entry) => entry.id}
                renderOption={(entry) => (
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate">{entry.name}</span>
                    <span className="text-xs text-muted-foreground">
                      <span className="font-mono">{entry.code}</span>
                      {entry.phone ? ` · ${formatBdPhone(entry.phone)}` : ""}
                    </span>
                  </span>
                )}
                renderValue={(entry) => entry.name}
                placeholder="Search customers"
                queryKey={["customers", "referrer-picker"]}
              />
            </Field>
          )}
          <FormError message={problem} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              Record referral
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** MKT-07 on the customer page: their code to share, who they brought, who brought them. */
export function CustomerReferrals({ customer }: { customer: { id: string; name: string } }) {
  const { can } = useSession();
  const [recording, setRecording] = useState(false);
  const cancel = useCancelReferral();
  const canList = can("referral.manage");
  const code = useQuery({
    queryKey: [...marketingKeys.all, "referral-code", customer.id],
    queryFn: () => api.get<ReferralCodeDto>(`/referrals/codes/${customer.id}`),
  });
  const query = { customerId: customer.id, pageSize: CUSTOMER_REFERRALS, sort: "-createdAt" };
  const referrals = useQuery({
    queryKey: marketingKeys.list("referrals", query),
    queryFn: () => api.list<ReferralDto>("/referrals", { query }),
    enabled: canList,
  });
  const referredBy = referrals.data?.data.find((entry) => entry.referee.id === customer.id);
  const canRecord = can("customer.create") && (!canList || (referrals.isSuccess && !referredBy));
  return (
    <div className="flex flex-col gap-6">
      <section
        aria-labelledby="ref-code-title"
        className="flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex flex-col gap-1">
          <h2 id="ref-code-title" className="text-sm font-medium text-muted-foreground">
            Referral code
          </h2>
          {code.isPending ? (
            <PageSkeleton rows={1} />
          ) : code.isError ? (
            <ErrorState error={code.error} onRetry={() => void code.refetch()} />
          ) : (
            <>
              <p className="font-mono text-2xl font-semibold tracking-wider">{code.data.code}</p>
              <p className="text-sm text-muted-foreground">
                {code.data.referrals.toLocaleString("en-US")} referred ·{" "}
                {code.data.rewarded.toLocaleString("en-US")} rewarded
              </p>
            </>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {code.isSuccess ? (
            <Button
              variant="outline"
              onClick={() =>
                void navigator.clipboard
                  .writeText(code.data.code)
                  .then(() => toast.success("Code copied"))
                  .catch(() => toast.error("Could not copy; select the code instead"))
              }
            >
              <Copy aria-hidden />
              Copy code
            </Button>
          ) : null}
          {canRecord ? (
            <Button variant="outline" onClick={() => setRecording(true)}>
              <UserPlus aria-hidden />
              Record who referred them
            </Button>
          ) : null}
        </div>
      </section>
      {canList ? (
        referrals.isPending ? (
          <PageSkeleton rows={3} />
        ) : referrals.isError ? (
          <ErrorState error={referrals.error} onRetry={() => void referrals.refetch()} />
        ) : referrals.data.data.length === 0 ? (
          <EmptyState
            icon={Gift}
            title="No referrals"
            description={`${customer.name} has not been referred and has not brought anyone yet.`}
          />
        ) : (
          <ul className="flex flex-col gap-2" aria-label="Referrals">
            {referrals.data.data.map((referral) => (
              <li
                key={referral.id}
                className="flex flex-wrap items-start justify-between gap-2 rounded-lg border p-3"
              >
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-medium">{referralSideText(referral, customer.id)}</span>
                  <span className="text-sm text-muted-foreground">
                    {formatDate(referral.createdAt)} · buy by {formatDate(referral.qualifyBy)}
                    {referral.status === "rewarded" ? ` · ${rewardText(referral)}` : ""}
                  </span>
                  {referral.cancelReason ? (
                    <span className="text-sm">Cancelled: {referral.cancelReason}</span>
                  ) : null}
                </span>
                <span className="flex items-center gap-2">
                  <ReferralStatus referral={referral} />
                  {canCancelReferral(referral.status) ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Cancel the referral of ${referral.referee.name}`}
                      onClick={() => cancel.ask(referral)}
                    >
                      <Ban aria-hidden />
                      Cancel
                    </Button>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        )
      ) : null}
      {recording ? (
        <RecordReferralDialog customer={customer} onClose={() => setRecording(false)} />
      ) : null}
      {cancel.dialog}
    </div>
  );
}

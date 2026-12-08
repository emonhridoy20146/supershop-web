"use client";

import {
  couponCodeSchema,
  paisa,
  PROMOTION_TYPE_LABELS,
  PROMOTION_TYPES,
  uuidv7,
  type BrandDto,
  type PromotionFunderDto,
  type CouponDto,
  type Paisa,
  type PromotionDto,
  type PromotionFunding,
  type PromotionStatus,
  type SupplierDto,
} from "@supershop/shared";
import { PromotionForecastLift } from "@/features/analytics/forecast-calendar";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Ban, CheckCircle2, Pencil, Plus, StopCircle, Tag, TicketPercent } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge, type Status } from "@/components/status-badge";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { PromotionEditor } from "./promotion-form";
import {
  describeOffer,
  fromLocalInput,
  fundingText,
  tenderText,
  toLocalInput,
} from "./promotion-model";
import { TARGET_LABELS } from "./target-picker";

const keys = {
  all: ["promotions"] as const,
  list: (query: object) => ["promotions", "list", query] as const,
  detail: (id: string) => ["promotions", "detail", id] as const,
  coupons: (id: string) => ["promotions", "coupons", id] as const,
};

const STATUS: Readonly<Record<PromotionStatus, { status: Status; label: string }>> = {
  scheduled: { status: "pending", label: "Scheduled" },
  running: { status: "active", label: "Running" },
  ended: { status: "completed", label: "Ended" },
  inactive: { status: "inactive", label: "Switched off" },
};

export function PromotionStatusBadge({ status }: { status: PromotionStatus }) {
  return <StatusBadge status={STATUS[status].status} label={STATUS[status].label} />;
}

function period(promotion: Pick<PromotionDto, "startsAt" | "endsAt">) {
  return `${formatDateTime(promotion.startsAt)} – ${promotion.endsAt ? formatDateTime(promotion.endsAt) : "until ended"}`;
}

const columns: ColumnDef<PromotionDto>[] = [
  {
    id: "name",
    header: "Promotion",
    cell: ({ row }) => (
      <span className="flex min-w-48 flex-col">
        <Link href={`/promotions/${row.original.id}`} className="font-medium hover:underline">
          {row.original.name}
        </Link>
        <span className="text-xs text-muted-foreground">{describeOffer(row.original)}</span>
      </span>
    ),
    meta: { label: "Promotion", sortField: "name", csv: (promotion) => promotion.name },
  },
  {
    id: "type",
    header: "Kind",
    cell: ({ row }) => PROMOTION_TYPE_LABELS[row.original.type],
    meta: {
      label: "Kind",
      lowPriority: true,
      csv: (promotion) => PROMOTION_TYPE_LABELS[promotion.type],
    },
  },
  {
    id: "startsAt",
    header: "Runs",
    cell: ({ row }) => <span className="text-sm">{period(row.original)}</span>,
    meta: {
      label: "Runs",
      sortField: "startsAt",
      csv: (promotion) => `${promotion.startsAt} ${promotion.endsAt ?? ""}`,
    },
  },
  {
    id: "where",
    header: "Where",
    cell: ({ row }) =>
      row.original.branches.length === 0
        ? "All branches"
        : row.original.branches.map((branch) => branch.code).join(", "),
    meta: {
      label: "Where",
      lowPriority: true,
      csv: (promotion) => promotion.branches.map((branch) => branch.code).join(" "),
    },
  },
  {
    id: "usage",
    header: "Given",
    cell: ({ row }) => (
      <span className="flex flex-col items-end">
        <Money value={paisa(row.original.usage.discountPaisa)} />
        <span className="text-xs text-muted-foreground">
          {row.original.usage.uses.toLocaleString("en-US")} uses
        </span>
      </span>
    ),
    meta: { label: "Given", align: "right", csv: (promotion) => promotion.usage.discountPaisa },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => (
      <span className="flex flex-wrap gap-1">
        <PromotionStatusBadge status={row.original.status} />
        {row.original.couponOnly ? <Badge tone="info">Coupon</Badge> : null}
      </span>
    ),
    meta: { label: "Status", csv: (promotion) => STATUS[promotion.status].label },
  },
];

/** PRC-03…05: promotions running, scheduled and ended. */
export function PromotionsList() {
  const router = useRouter();
  const { can } = useSession();
  const screen = useListScreen<PromotionDto>({
    screen: "promotions.list",
    path: "/promotions",
    queryKey: (query) => keys.list(query),
    sort: "-startsAt",
    filters: { status: "all", type: "", couponOnly: "" },
  });
  const { state, update } = screen;
  const addButton = can("promotion.manage") ? (
    <Button asChild>
      <Link href="/promotions/new">
        <Plus aria-hidden />
        New promotion
      </Link>
    </Button>
  ) : undefined;
  return (
    <>
      <PageHeader
        title="Promotions"
        description="Discounts, multi-buys, bundles, bill offers and coupons; the till gives each customer the best one."
        primaryAction={addButton}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(promotion) => promotion.id}
        onOpen={(promotion) => router.push(`/promotions/${promotion.id}`)}
        caption="Promotions"
        exportName="promotions"
        toolbar={
          <FilterBar
            search={{ value: state.q, onChange: (q) => update({ q }), placeholder: "Search name" }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "all",
                options: [
                  { value: "all", label: "Any status" },
                  ...(Object.keys(STATUS) as PromotionStatus[]).map((value) => ({
                    value,
                    label: STATUS[value].label,
                  })),
                ],
                onChange: (status) => update({ status }),
              },
              {
                key: "type",
                label: "Kind",
                value: state.filters.type ?? "",
                options: [
                  { value: "", label: "Any kind" },
                  ...PROMOTION_TYPES.map((value) => ({
                    value,
                    label: PROMOTION_TYPE_LABELS[value],
                  })),
                ],
                onChange: (type) => update({ type }),
              },
              {
                key: "couponOnly",
                label: "Coupons",
                value: state.filters.couponOnly ?? "",
                options: [
                  { value: "", label: "With or without coupons" },
                  { value: "true", label: "Coupon promotions" },
                ],
                onChange: (couponOnly) => update({ couponOnly }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(promotion) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 truncate font-medium">{promotion.name}</span>
              <PromotionStatusBadge status={promotion.status} />
            </div>
            <span className="text-sm">{describeOffer(promotion)}</span>
            <span className="text-xs text-muted-foreground">{period(promotion)}</span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Tag}
            title={screen.filtered ? "No promotions match" : "No promotions yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Create an offer: a discount, buy 2 get 1, a bundle or a bill discount."
            }
            action={
              screen.filtered ? (
                <Button variant="outline" onClick={screen.clearFilters}>
                  Clear filters
                </Button>
              ) : (
                addButton
              )
            }
          />
        }
      />
    </>
  );
}

function usePromotion(id: string) {
  return useQuery({
    queryKey: keys.detail(id),
    queryFn: () => api.get<PromotionDto>(`/promotions/${id}`),
  });
}

/** The funder's name (supplier, brand, bank or wallet) of a funded promotion. */
function useFunderName(funding: PromotionFunding | undefined) {
  return useQuery({
    queryKey: ["promotion-funder", funding?.source, funding?.funderId],
    queryFn: async () => {
      if (!funding?.funderId) return "";
      if (funding.source === "supplier")
        return (await api.get<SupplierDto>(`/suppliers/${funding.funderId}`)).name;
      if (funding.source === "brand")
        return (await api.get<BrandDto>(`/brands/${funding.funderId}`)).name;
      if (funding.source === "bank" || funding.source === "mfs")
        return (await api.get<PromotionFunderDto>(`/promotion-funders/${funding.funderId}`)).name;
      return funding.funderId;
    },
    enabled: Boolean(funding?.funderId),
    staleTime: 60_000,
  });
}

export function PromotionNew() {
  return (
    <>
      <PageHeader
        title="New promotion"
        breadcrumbs={[{ label: "Promotions", href: "/promotions" }, { label: "New" }]}
      />
      <PromotionEditor />
    </>
  );
}

export function PromotionEdit({ id }: { id: string }) {
  const promotion = usePromotion(id);
  const funder = useFunderName(promotion.data?.funding);
  const crumbs = [{ label: "Promotions", href: "/promotions" }];
  if (
    promotion.isPending ||
    promotion.isError ||
    (promotion.data.funding.funderId && funder.isPending)
  )
    return (
      <>
        <PageHeader title="Edit promotion" breadcrumbs={crumbs} />
        {promotion.isError ? (
          <ErrorState error={promotion.error} onRetry={() => void promotion.refetch()} />
        ) : (
          <PageSkeleton />
        )}
      </>
    );
  const data = promotion.data;
  return (
    <>
      <PageHeader
        title={`Edit ${data.name}`}
        breadcrumbs={[
          ...crumbs,
          { label: data.name, href: `/promotions/${id}` },
          { label: "Edit" },
        ]}
      />
      {data.status === "ended" ? (
        <Alert tone="info" title="This promotion has ended">
          An ended promotion is kept as it was. Create a new one to run the offer again.
        </Alert>
      ) : (
        <PromotionEditor key={data.updatedAt} promotion={data} funderName={funder.data ?? ""} />
      )}
    </>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </>
  );
}

function CouponDialog({
  promotion,
  coupon,
  onClose,
}: {
  promotion: PromotionDto;
  coupon: CouponDto | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [id] = useState(() => uuidv7());
  const [code, setCode] = useState(coupon?.code ?? "");
  const [maxUses, setMaxUses] = useState(coupon?.maxUses ? String(coupon.maxUses) : "");
  const [perCustomer, setPerCustomer] = useState(
    coupon?.maxUsesPerCustomer ? String(coupon.maxUsesPerCustomer) : "",
  );
  const [minBill, setMinBill] = useState<Paisa | null>(
    coupon && coupon.minBillPaisa > 0 ? paisa(coupon.minBillPaisa) : null,
  );
  const [from, setFrom] = useState(coupon?.validFrom ? toLocalInput(coupon.validFrom) : "");
  const [to, setTo] = useState(coupon?.validTo ? toLocalInput(coupon.validTo) : "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      coupon
        ? api.patch<CouponDto>(`/coupons/${coupon.id}`, body)
        : api.post<CouponDto>("/coupons", body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.all }),
  });
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const problems: Record<string, string> = {};
        const parsed = couponCodeSchema.safeParse(code);
        if (!coupon && !parsed.success)
          problems.code = parsed.error.issues[0]?.message ?? "Check the code";
        setErrors(problems);
        if (Object.keys(problems).length > 0) return;
        const body = {
          maxUses: maxUses ? Number(maxUses) : null,
          maxUsesPerCustomer: perCustomer ? Number(perCustomer) : null,
          minBillPaisa: minBill ?? 0,
          validFrom: fromLocalInput(from),
          validTo: fromLocalInput(to),
        };
        save
          .mutateAsync(
            coupon
              ? { ...body, ifUnmodifiedSince: coupon.updatedAt }
              : {
                  id,
                  code: parsed.success ? parsed.data : code,
                  promotionId: promotion.id,
                  customerId: null,
                  ...body,
                },
          )
          .then(
            () => {
              toast.success(coupon ? "Coupon saved" : "Coupon added");
              onClose();
            },
            (error: unknown) => setFormError(errorMessage(error)),
          );
      }}
    >
      <DialogHeader>
        <DialogTitle>{coupon ? `Edit ${coupon.code}` : "Add coupon"}</DialogTitle>
        <DialogDescription>
          A code the customer gives at the till to get “{promotion.name}”.
        </DialogDescription>
      </DialogHeader>
      <FormError message={formError} />
      <Field id="coupon-code" label="Code" required error={errors.code}>
        <Input
          id="coupon-code"
          value={code}
          onChange={(event) => setCode(event.target.value.toUpperCase())}
          maxLength={30}
          className="font-mono uppercase"
          disabled={coupon !== null}
          autoFocus
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field id="coupon-uses" label="Uses in all">
          <Input
            id="coupon-uses"
            inputMode="numeric"
            value={maxUses}
            onChange={(event) => setMaxUses(event.target.value.replace(/\D/g, "").slice(0, 9))}
            className="text-right tabular-nums"
          />
        </Field>
        <Field id="coupon-per-customer" label="Per customer">
          <Input
            id="coupon-per-customer"
            inputMode="numeric"
            value={perCustomer}
            onChange={(event) => setPerCustomer(event.target.value.replace(/\D/g, "").slice(0, 5))}
            className="text-right tabular-nums"
          />
        </Field>
        <Field id="coupon-min" label="Bill of at least">
          <MoneyInput id="coupon-min" value={minBill} onChange={setMinBill} />
        </Field>
        <Field id="coupon-from" label="Valid from">
          <Input
            id="coupon-from"
            type="datetime-local"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
          />
        </Field>
        <Field id="coupon-to" label="Valid until">
          <Input
            id="coupon-to"
            type="datetime-local"
            value={to}
            onChange={(event) => setTo(event.target.value)}
          />
        </Field>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending} aria-busy={save.isPending}>
          {save.isPending ? "Saving…" : "Save coupon"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function Coupons({ promotion }: { promotion: PromotionDto }) {
  const { can } = useSession();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<CouponDto | "new" | null>(null);
  const [shown, setShown] = useState<CouponDto | "new" | null>(null);
  if (editing !== null && editing !== shown) setShown(editing);
  const coupons = useQuery({
    queryKey: keys.coupons(promotion.id),
    queryFn: () =>
      api.list<CouponDto>("/coupons", {
        query: { promotionId: promotion.id, status: "all", pageSize: 100 },
      }),
  });
  const toggle = useMutation({
    mutationFn: (coupon: CouponDto) =>
      api.patch(`/coupons/${coupon.id}`, {
        isActive: !coupon.isActive,
        ifUnmodifiedSince: coupon.updatedAt,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.all }),
    onError: (error) => toast.error(errorMessage(error)),
  });
  const canManage = can("coupon.manage") && promotion.status !== "ended";
  return (
    <div className="flex flex-col gap-3">
      {!promotion.couponOnly ? (
        <Alert tone="info" title="Not a coupon promotion">
          It applies without a code. Switch on “Only with a coupon code” in the promotion to give it
          through coupons.
        </Alert>
      ) : canManage ? (
        <Button className="self-start" onClick={() => setEditing("new")}>
          <Plus aria-hidden />
          Add coupon
        </Button>
      ) : null}
      {coupons.isPending ? (
        <PageSkeleton />
      ) : coupons.isError ? (
        <ErrorState error={coupons.error} onRetry={() => void coupons.refetch()} />
      ) : coupons.data.data.length === 0 ? (
        <EmptyState
          icon={TicketPercent}
          title="No coupons"
          description="Codes you add are listed here with how often they were used."
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <caption className="sr-only">Coupons</caption>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Code</TableHead>
                <TableHead className="text-right">Used</TableHead>
                <TableHead>Valid</TableHead>
                <TableHead>Status</TableHead>
                {canManage ? <TableHead className="sr-only">Actions</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {coupons.data.data.map((coupon) => (
                <TableRow key={coupon.id}>
                  <TableCell className="font-mono font-medium">{coupon.code}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {coupon.usedCount}
                    {coupon.maxUses ? ` / ${coupon.maxUses}` : ""}
                  </TableCell>
                  <TableCell className="text-sm">
                    {coupon.validFrom || coupon.validTo
                      ? `${coupon.validFrom ? formatDateTime(coupon.validFrom) : "now"} – ${coupon.validTo ? formatDateTime(coupon.validTo) : "the end"}`
                      : "While the promotion runs"}
                    {coupon.minBillPaisa > 0 ? (
                      <span className="block text-xs text-muted-foreground">
                        Bills from <Money value={paisa(coupon.minBillPaisa)} />
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={coupon.isActive ? "active" : "inactive"} />
                  </TableCell>
                  {canManage ? (
                    <TableCell className="text-right whitespace-nowrap">
                      <Button variant="ghost" size="sm" onClick={() => setEditing(coupon)}>
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={toggle.isPending}
                        onClick={() => toggle.mutate(coupon)}
                      >
                        {coupon.isActive ? "Switch off" : "Switch on"}
                      </Button>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          {shown ? (
            <CouponDialog
              key={shown === "new" ? "new" : shown.id}
              promotion={promotion}
              coupon={shown === "new" ? null : shown}
              onClose={() => setEditing(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

type Confirming = "end" | "deactivate" | "activate" | null;

/** One promotion: what it gives, where and to whom, its limits, use so far and coupons. */
export function PromotionPage({ id }: { id: string }) {
  const router = useRouter();
  const { can } = useSession();
  const queryClient = useQueryClient();
  const promotion = usePromotion(id);
  const funder = useFunderName(promotion.data?.funding);
  const [confirming, setConfirming] = useState<Confirming>(null);
  const act = useMutation({
    mutationFn: ({ kind, reason }: { kind: Exclude<Confirming, null>; reason: string }) =>
      kind === "end"
        ? api.post(`/promotions/${id}/end`, { reason })
        : api.post(`/promotions/${id}/${kind}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.all }),
  });
  const crumbs = [{ label: "Promotions", href: "/promotions" }];
  if (promotion.isPending || promotion.isError)
    return (
      <>
        <PageHeader title="Promotion" breadcrumbs={crumbs} />
        {promotion.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={promotion.error} onRetry={() => void promotion.refetch()} />
        )}
      </>
    );
  const data = promotion.data;
  const manage = can("promotion.manage");
  const kind = confirming ?? "end";
  const text = {
    end: {
      title: `End ${data.name} now?`,
      description:
        "It stops at once at every till. An ended promotion is kept as it was and cannot run again.",
      label: "End now",
      reason: true,
      destructive: true,
    },
    deactivate: {
      title: `Switch off ${data.name}?`,
      description:
        data.status === "scheduled"
          ? "It will not start until it is switched on again."
          : "It stops being given until it is switched on again.",
      label: "Switch off",
      reason: false,
      destructive: true,
    },
    activate: {
      title: `Switch on ${data.name}?`,
      description: "It runs again within its dates.",
      label: "Switch on",
      reason: false,
      destructive: false,
    },
  } as const;
  const eligibility = [
    data.eligibility.memberOnly ||
    data.eligibility.customerGroupIds.length > 0 ||
    data.eligibility.tierIds.length > 0
      ? "Members only"
      : "Every customer",
    data.eligibility.customerGroupIds.length > 0
      ? `${data.eligibility.customerGroupIds.length} customer group(s)`
      : null,
    data.eligibility.tierIds.length > 0
      ? `${data.eligibility.tierIds.length} membership tier(s)`
      : null,
    data.couponOnly ? "with a coupon code" : null,
  ]
    .filter(Boolean)
    .join(", ");
  const limits = [
    data.limits.maxDiscountPerBillPaisa !== null ? (
      <>
        at most <Money value={paisa(data.limits.maxDiscountPerBillPaisa)} /> per bill
      </>
    ) : null,
    data.limits.campaignBudgetPaisa !== null ? (
      <>
        budget <Money value={paisa(data.limits.campaignBudgetPaisa)} />
      </>
    ) : null,
    data.limits.perCustomerBudgetPaisa !== null ? (
      <>
        <Money value={paisa(data.limits.perCustomerBudgetPaisa)} /> per customer
      </>
    ) : null,
    data.limits.maxUses !== null ? `${data.limits.maxUses} uses` : null,
    data.limits.maxUsesPerCustomer !== null
      ? `${data.limits.maxUsesPerCustomer} uses per customer`
      : null,
  ].filter(Boolean);
  return (
    <>
      <DocumentPage
        title={data.name}
        breadcrumbs={[...crumbs, { label: data.name }]}
        status={<PromotionStatusBadge status={data.status} />}
        facts={[
          { label: "Offer", value: describeOffer(data) },
          {
            label: "Given",
            value: (
              <>
                <Money value={paisa(data.usage.discountPaisa)} /> in{" "}
                {data.usage.uses.toLocaleString("en-US")} uses
              </>
            ),
          },
          ...(can("forecast.view") && data.status !== "ended"
            ? [{ label: "Forecast lift", value: <PromotionForecastLift promotion={data} /> }]
            : []),
        ]}
        primaryAction={
          manage && data.status !== "ended" ? (
            <Button onClick={() => router.push(`/promotions/${data.id}/edit`)}>
              <Pencil aria-hidden />
              Edit
            </Button>
          ) : undefined
        }
        actions={
          manage
            ? [
                ...(data.status === "running"
                  ? [
                      {
                        label: "End now",
                        icon: StopCircle,
                        destructive: true,
                        onSelect: () => setConfirming("end"),
                      },
                    ]
                  : []),
                ...(data.status === "running" || data.status === "scheduled"
                  ? [
                      {
                        label: "Switch off",
                        icon: Ban,
                        destructive: true,
                        onSelect: () => setConfirming("deactivate"),
                      },
                    ]
                  : []),
                ...(data.status === "inactive"
                  ? [
                      {
                        label: "Switch on",
                        icon: CheckCircle2,
                        onSelect: () => setConfirming("activate"),
                      },
                    ]
                  : []),
              ]
            : []
        }
        tabs={[
          {
            value: "details",
            label: "Details",
            content: (
              <dl className="grid gap-x-6 gap-y-2 rounded-lg border p-4 text-sm sm:grid-cols-[auto_1fr]">
                <Detail label="Kind">{PROMOTION_TYPE_LABELS[data.type]}</Detail>
                {data.description ? <Detail label="Description">{data.description}</Detail> : null}
                <Detail label="Runs">{period(data)}</Detail>
                {data.schedule ? (
                  <Detail label="Days and hours">
                    {data.schedule.daysOfWeek
                      .map((day) => ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][day - 1])
                      .join(", ")}
                    {data.schedule.windows.length > 0
                      ? ` · ${data.schedule.windows.map((window) => `${window.from}–${window.to}`).join(", ")}`
                      : " · all day"}
                  </Detail>
                ) : null}
                <Detail label="Items">
                  {data.appliesToAll
                    ? "Every item"
                    : data.targets.length === 0
                      ? data.type === "bill_discount"
                        ? "The whole bill"
                        : "The bundle's items"
                      : data.targets
                          .map((target) => `${TARGET_LABELS[target.type]}: ${target.name}`)
                          .join("; ")}
                </Detail>
                {data.exclusions.length > 0 ? (
                  <Detail label="Except">
                    {data.exclusions
                      .map((target) => `${TARGET_LABELS[target.type]}: ${target.name}`)
                      .join("; ")}
                  </Detail>
                ) : null}
                <Detail label="Branches">
                  {data.branches.length === 0
                    ? "All branches"
                    : data.branches.map((branch) => `${branch.code} · ${branch.name}`).join(", ")}
                </Detail>
                <Detail label="Channels">
                  {data.channels.length === 0
                    ? "Shop counter and online"
                    : data.channels
                        .map((channel) => (channel === "pos" ? "Shop counter" : "Online"))
                        .join(", ")}
                </Detail>
                <Detail label="Customers">{eligibility}</Detail>
                {data.tender ? (
                  <Detail label="Payment">
                    Paid with {tenderText(data.tender.methods)}
                    {data.tender.cardBinPrefixes.length > 0
                      ? ` (cards ${data.tender.cardBinPrefixes.join(", ")})`
                      : ""}
                    {data.tender.campaignCodes.length > 0
                      ? ` · codes ${data.tender.campaignCodes.join(", ")}`
                      : ""}
                    {data.tender.minTenderPaisa > 0 ? (
                      <>
                        {" "}
                        · at least <Money value={paisa(data.tender.minTenderPaisa)} />
                      </>
                    ) : null}
                  </Detail>
                ) : null}
                <Detail label="Limits">
                  {limits.length === 0
                    ? "None"
                    : limits.map((limit, index) => (
                        <span key={index}>
                          {index > 0 ? " · " : ""}
                          {limit}
                        </span>
                      ))}
                </Detail>
                <Detail label="Paid by">{fundingText(data.funding, funder.data ?? "")}</Detail>
                <Detail label="Priority">{data.priority}</Detail>
                <Detail label="Created">
                  {formatDateTime(data.createdAt)}
                  {data.createdBy ? ` by ${data.createdBy.name}` : ""}
                </Detail>
              </dl>
            ),
          },
          {
            value: "coupons",
            label: `Coupons (${data.couponCount})`,
            content: <Coupons promotion={data} />,
          },
        ]}
        timeline={{ entityType: "promotion", entityId: data.id }}
      />
      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => (open ? undefined : setConfirming(null))}
        title={text[kind].title}
        description={text[kind].description}
        confirmLabel={text[kind].label}
        destructive={text[kind].destructive}
        requireReason={text[kind].reason}
        pending={act.isPending}
        onConfirm={(reason) =>
          act.mutate(
            { kind, reason },
            {
              onSuccess: () => {
                setConfirming(null);
                toast.success(
                  kind === "end"
                    ? "Promotion ended"
                    : kind === "deactivate"
                      ? "Promotion switched off"
                      : "Promotion switched on",
                );
              },
              onError: (error) => toast.error(errorMessage(error)),
            },
          )
        }
      />
    </>
  );
}

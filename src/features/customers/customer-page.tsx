"use client";

import dynamic from "next/dynamic";
import {
  formatBdPhone,
  paisa,
  POINTS_ENTRY_TYPE_LABELS,
  uuidv7,
  type CustomerAddressDto,
  type CustomerDto,
  type CustomerSaleDto,
  type CustomerSalesSummaryDto,
  type PointsEntryDto,
  type PointsSummaryDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import {
  Ban,
  CreditCard,
  Home,
  MapPin,
  Pencil,
  Plus,
  ReceiptText,
  RotateCcw,
  Sparkles,
  Star,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DocumentPage } from "@/components/document-page";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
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
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useSession } from "@/features/auth/session";
import { CustomerMessages } from "@/features/messaging/message-log";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { CustomerWallet } from "@/features/stored-value/wallet";
import { api } from "@/lib/api";
import { formatDate, formatDateTime, formatPercent } from "@/lib/format";
import { customerKeys, useCustomer, useCustomerMutation } from "./api";
import { CREDIT_TONE } from "./customers-list";
import { LegalHoldBadge } from "@/features/legal-holds/held-badge";
import { useLegalHoldActions } from "@/features/legal-holds/hold-link";

// Code-split (05 §11): the tabs past the row ("More") load when they are opened.
const CustomerTier = dynamic(async () => (await import("./tiers")).CustomerTier);
const CustomerReferrals = dynamic(
  async () => (await import("@/features/marketing/referrals")).CustomerReferrals,
);
const CustomerInsights = dynamic(
  async () => (await import("./customer-insights")).CustomerInsights,
);
const CustomerConsents = dynamic(
  async () => (await import("@/features/messaging/consents")).CustomerConsents,
);

/** The tickets tab brings the service desk list; it loads when opened (8.5). */
const CustomerTickets = dynamic(
  async () => (await import("@/features/service/tickets")).CustomerTickets,
);

/** CUS-09/10 (D-243): data requests and erasure; loads when the tab is opened. */
const CustomerPrivacy = dynamic(
  async () => (await import("@/features/privacy/customer-privacy")).CustomerPrivacy,
);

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
  if (pages <= 1) return null;
  return (
    <div className="flex items-center justify-end gap-2 text-sm">
      <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        Previous
      </Button>
      <span className="tabular-nums">
        {page} / {pages}
      </span>
      <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        Next
      </Button>
    </div>
  );
}

// Addresses ------------------------------------------------------------------------------------------

function AddressDialog({
  customer,
  address,
  onClose,
}: {
  customer: CustomerDto;
  address: CustomerAddressDto | null;
  onClose: () => void;
}) {
  const mutation = useCustomerMutation();
  const [id] = useState(() => uuidv7());
  const [label, setLabel] = useState(
    address?.label ?? (customer.addresses.length === 0 ? "Home" : ""),
  );
  const [line, setLine] = useState(address?.line ?? "");
  const [area, setArea] = useState(address?.area ?? "");
  const [isDefault, setIsDefault] = useState(address?.isDefault ?? customer.addresses.length === 0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const problems: Record<string, string> = {};
        if (!label.trim()) problems.label = "Name the address, e.g. Home or Shop";
        if (!line.trim()) problems.line = "Enter the address";
        setErrors(problems);
        if (Object.keys(problems).length > 0) return;
        const body = {
          label: label.trim(),
          line: line.trim(),
          area: area.trim() || null,
          isDefault,
        };
        mutation.mutate(
          address
            ? { method: "patch", path: `/customers/${customer.id}/addresses/${address.id}`, body }
            : {
                method: "post",
                path: `/customers/${customer.id}/addresses`,
                body: { id, ...body },
              },
          {
            onSuccess: () => {
              toast.success(address ? "Address saved" : "Address added");
              onClose();
            },
            onError: (error) => setFormError(errorMessage(error)),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>{address ? `Edit ${address.label}` : "Add address"}</DialogTitle>
        <DialogDescription>Where deliveries for {customer.name} go.</DialogDescription>
      </DialogHeader>
      <FormError message={formError} />
      <Field id="address-label" label="Name" required error={errors.label}>
        <Input
          id="address-label"
          value={label}
          onChange={(event) => setLabel(event.target.value)}
          maxLength={40}
        />
      </Field>
      <Field id="address-line" label="Address" required error={errors.line}>
        <Input
          id="address-line"
          value={line}
          onChange={(event) => setLine(event.target.value)}
          maxLength={300}
          placeholder="House, road, village or ward"
        />
      </Field>
      <Field id="address-area" label="Area">
        <Input
          id="address-area"
          value={area}
          onChange={(event) => setArea(event.target.value)}
          maxLength={120}
        />
      </Field>
      <div className="flex items-center gap-2">
        <Checkbox
          id="address-default"
          checked={isDefault}
          onCheckedChange={(value) => setIsDefault(value === true)}
        />
        <Label htmlFor="address-default" className="font-normal">
          Default delivery address
        </Label>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          {mutation.isPending ? "Saving…" : "Save address"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function Overview({ customer }: { customer: CustomerDto }) {
  const { can } = useSession();
  const mutation = useCustomerMutation();
  const [editing, setEditing] = useState<CustomerAddressDto | "new" | null>(null);
  // Kept while the dialog closes, so it does not empty out during its closing animation.
  const [shown, setShown] = useState<CustomerAddressDto | "new" | null>(null);
  if (editing !== null && editing !== shown) setShown(editing);
  const [removing, setRemoving] = useState<CustomerAddressDto | null>(null);
  const canEdit = can("customer.update");
  return (
    <div className="flex flex-col gap-4">
      <dl className="grid gap-x-6 gap-y-2 rounded-lg border p-4 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-muted-foreground">Mobile</dt>
        <dd className="tabular-nums">{customer.phone ? formatBdPhone(customer.phone) : "—"}</dd>
        <dt className="text-muted-foreground">Email</dt>
        <dd className="break-all">{customer.email ?? "—"}</dd>
        <dt className="text-muted-foreground">Group</dt>
        <dd>
          {customer.group
            ? `${customer.group.name}${customer.group.discountBp ? ` · ${formatPercent(customer.group.discountBp)} member discount` : ""}`
            : "—"}
        </dd>
        <dt className="text-muted-foreground">Home branch</dt>
        <dd>
          {customer.homeBranch ? `${customer.homeBranch.code} · ${customer.homeBranch.name}` : "—"}
        </dd>
        <dt className="text-muted-foreground">Marketing</dt>
        <dd>
          {customer.marketingConsent
            ? "Agrees to offers by SMS and email"
            : "No marketing messages"}
        </dd>
        <dt className="text-muted-foreground">Loyalty</dt>
        <dd>
          {customer.loyaltyConsent ? "In the loyalty programme" : "Not in the loyalty programme"}
        </dd>
        {customer.notes ? (
          <>
            <dt className="text-muted-foreground">Notes</dt>
            <dd>{customer.notes}</dd>
          </>
        ) : null}
        <dt className="text-muted-foreground">Customer since</dt>
        <dd>{formatDate(customer.createdAt)}</dd>
      </dl>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Addresses</h2>
        {canEdit && customer.addresses.length < 10 ? (
          <Button variant="outline" size="sm" onClick={() => setEditing("new")}>
            <Plus aria-hidden />
            Add address
          </Button>
        ) : null}
      </div>
      {customer.addresses.length === 0 ? (
        <EmptyState icon={MapPin} title="No addresses" description="Add one for home delivery." />
      ) : (
        <ul className="flex flex-col divide-y rounded-lg border">
          {customer.addresses.map((address) => (
            <li key={address.id} className="flex items-start justify-between gap-2 p-3">
              <span className="flex min-w-0 flex-col">
                <span className="flex items-center gap-2 font-medium">
                  <Home className="size-4 text-muted-foreground" aria-hidden />
                  {address.label}
                  {address.isDefault ? <Badge tone="info">Default</Badge> : null}
                </span>
                <span className="text-sm">{address.line}</span>
                {address.area ? (
                  <span className="text-xs text-muted-foreground">{address.area}</span>
                ) : null}
              </span>
              {canEdit ? (
                <span className="flex shrink-0">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Edit ${address.label}`}
                    onClick={() => setEditing(address)}
                  >
                    <Pencil aria-hidden />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${address.label}`}
                    onClick={() => setRemoving(address)}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          {shown ? (
            <AddressDialog
              key={shown === "new" ? "new" : shown.id}
              customer={customer}
              address={shown === "new" ? null : shown}
              onClose={() => setEditing(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => (open ? undefined : setRemoving(null))}
        title={`Remove ${removing?.label ?? "this address"}?`}
        description="Orders already delivered keep their address."
        confirmLabel="Remove"
        destructive
        pending={mutation.isPending}
        onConfirm={() =>
          mutation.mutate(
            { method: "delete", path: `/customers/${customer.id}/addresses/${removing?.id ?? ""}` },
            {
              onSuccess: () => {
                setRemoving(null);
                toast.success("Address removed");
              },
              onError: (error) => toast.error(errorMessage(error)),
            },
          )
        }
      />
    </div>
  );
}

// Points -----------------------------------------------------------------------------------------------

function AdjustPointsDialog({ customer, onClose }: { customer: CustomerDto; onClose: () => void }) {
  const mutation = useCustomerMutation();
  const [id] = useState(() => uuidv7());
  const [direction, setDirection] = useState<"add" | "remove">("add");
  const [points, setPoints] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const problems: Record<string, string> = {};
        const count = Number(points);
        if (!/^\d+$/.test(points) || count === 0)
          problems.points = "Enter a whole number of points";
        else if (direction === "remove" && count > customer.pointsBalance)
          problems.points = `The customer has ${customer.pointsBalance.toLocaleString("en-US")} points`;
        if (!reason.trim()) problems.reason = "Say why";
        setErrors(problems);
        if (Object.keys(problems).length > 0) return;
        mutation.mutate(
          {
            method: "post",
            path: `/customers/${customer.id}/points/adjust`,
            body: { id, points: direction === "add" ? count : -count, reason: reason.trim() },
          },
          {
            onSuccess: () => {
              toast.success(direction === "add" ? "Points added" : "Points taken away");
              onClose();
            },
            onError: (error) => setFormError(errorMessage(error)),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Adjust points</DialogTitle>
        <DialogDescription>
          {customer.name} has {customer.pointsBalance.toLocaleString("en-US")} points. The change is
          kept in the points history with your name and reason.
        </DialogDescription>
      </DialogHeader>
      <FormError message={formError} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="points-direction" label="Change">
          <SelectControl
            id="points-direction"
            value={direction}
            onChange={(value) => setDirection(value as "add" | "remove")}
            placeholder="Change"
            options={[
              { value: "add", label: "Add points" },
              { value: "remove", label: "Take points away" },
            ]}
          />
        </Field>
        <Field id="points-count" label="Points" required error={errors.points}>
          <Input
            id="points-count"
            inputMode="numeric"
            value={points}
            onChange={(event) => setPoints(event.target.value.replace(/\D/g, "").slice(0, 7))}
            className="text-right tabular-nums"
            aria-invalid={errors.points ? true : undefined}
          />
        </Field>
      </div>
      <Field id="points-reason" label="Reason" required error={errors.reason}>
        <Input
          id="points-reason"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          maxLength={300}
          placeholder="e.g. Points missed on bill 1042"
          aria-invalid={errors.reason ? true : undefined}
        />
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          {mutation.isPending ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function Points({ customer }: { customer: CustomerDto }) {
  const { can } = useSession();
  const [page, setPage] = useState(1);
  const [adjusting, setAdjusting] = useState(false);
  const [adjustKey, setAdjustKey] = useState(0);
  const summary = useQuery({
    queryKey: customerKeys.points(customer.id),
    queryFn: () => api.get<PointsSummaryDto>(`/customers/${customer.id}/points`),
  });
  const ledger = useQuery({
    enabled: can("customer.view_details"),
    queryKey: customerKeys.pointsLedger(customer.id, { page }),
    queryFn: () =>
      api.list<PointsEntryDto>(`/customers/${customer.id}/points/ledger`, {
        query: { page, pageSize: 25 },
      }),
    placeholderData: (previous) => previous,
  });
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-sm font-medium text-muted-foreground">Balance</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums">
            {(summary.data?.balance ?? customer.pointsBalance).toLocaleString("en-US")}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Expiring in 30 days
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums">
            {summary.data ? summary.data.expiringSoon.toLocaleString("en-US") : "—"}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-sm font-medium text-muted-foreground">Next expiry</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold">
            {summary.data?.nextExpiryOn ? formatDate(summary.data.nextExpiryOn) : "—"}
          </CardContent>
        </Card>
      </div>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Points history</h2>
        {can("points.adjust") ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setAdjustKey((key) => key + 1);
              setAdjusting(true);
            }}
          >
            <Sparkles aria-hidden />
            Adjust points
          </Button>
        ) : null}
      </div>
      {!can("customer.view_details") ? (
        <p className="text-sm text-muted-foreground">
          The points history is shown to staff who may see customers&apos; full details.
        </p>
      ) : ledger.isPending ? (
        <PageSkeleton />
      ) : ledger.isError ? (
        <ErrorState error={ledger.error} onRetry={() => void ledger.refetch()} />
      ) : ledger.data.data.length === 0 ? (
        <EmptyState
          icon={Star}
          title="No points yet"
          description="Points are earned on purchases at the till."
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <caption className="sr-only">Points history</caption>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Date</TableHead>
                  <TableHead>What</TableHead>
                  <TableHead className="text-right">Points</TableHead>
                  <TableHead className="text-right">Balance</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {ledger.data.data.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell className="whitespace-nowrap tabular-nums">
                      {formatDate(entry.businessDate)}
                    </TableCell>
                    <TableCell>
                      <span className="flex min-w-48 flex-col">
                        <span>{POINTS_ENTRY_TYPE_LABELS[entry.type]}</span>
                        <span className="text-xs text-muted-foreground">
                          {[
                            entry.branch?.code,
                            entry.note,
                            entry.expiresOn ? `usable until ${formatDate(entry.expiresOn)}` : null,
                            entry.createdBy?.name,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </span>
                    </TableCell>
                    <TableCell
                      className={
                        entry.points < 0
                          ? "text-right tabular-nums text-destructive-strong"
                          : "text-right tabular-nums text-success-strong"
                      }
                    >
                      {entry.points > 0 ? "+" : ""}
                      {entry.points.toLocaleString("en-US")}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {entry.balanceAfter.toLocaleString("en-US")}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Pager
            page={page}
            total={ledger.data.meta.total}
            pageSize={ledger.data.meta.pageSize}
            onPage={setPage}
          />
        </>
      )}
      <Dialog open={adjusting} onOpenChange={setAdjusting}>
        <DialogContent>
          <AdjustPointsDialog
            key={adjustKey}
            customer={customer}
            onClose={() => setAdjusting(false)}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}

// Purchases ---------------------------------------------------------------------------------------------

function Purchases({ customer }: { customer: CustomerDto }) {
  const [page, setPage] = useState(1);
  const sales = useQuery({
    queryKey: customerKeys.sales(customer.id, { page }),
    queryFn: () =>
      api.getPage<CustomerSaleDto[]>(`/customers/${customer.id}/sales`, {
        query: { page, pageSize: 25 },
      }),
    placeholderData: (previous) => previous,
  });
  if (sales.isPending) return <PageSkeleton />;
  if (sales.isError) return <ErrorState error={sales.error} onRetry={() => void sales.refetch()} />;
  const meta = sales.data.meta as
    { total: number; pageSize: number; summary?: CustomerSalesSummaryDto } | undefined;
  const summary = meta?.summary;
  if (sales.data.data.length === 0)
    return (
      <EmptyState
        icon={ReceiptText}
        title="No purchases yet"
        description="Bills rung up for this customer at the till appear here."
      />
    );
  return (
    <div className="flex flex-col gap-4">
      {summary ? (
        <p className="text-sm text-muted-foreground">
          {summary.saleCount.toLocaleString("en-US")} bills,{" "}
          <Money value={paisa(summary.totalPaisa)} className="text-foreground" />
          {summary.lastSaleAt ? ` · last ${formatDate(summary.lastSaleAt)}` : ""}
          {summary.firstSaleAt ? ` · first ${formatDate(summary.firstSaleAt)}` : ""}
        </p>
      ) : null}
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <caption className="sr-only">Purchases</caption>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Bill</TableHead>
              <TableHead>Date</TableHead>
              <TableHead className="text-right">Items</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="text-right">On credit</TableHead>
              <TableHead className="text-right">Points</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sales.data.data.map((sale) => (
              <TableRow key={sale.id}>
                <TableCell>
                  <span className="flex flex-col">
                    <Link href={`/sales/${sale.id}`} className="font-mono hover:underline">
                      {sale.invoiceNo}
                    </Link>
                    {sale.status === "voided" ? <Badge tone="destructive">Voided</Badge> : null}
                  </span>
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  {formatDateTime(sale.soldAt)} · {sale.branch.code}
                </TableCell>
                <TableCell className="text-right tabular-nums">{sale.itemCount}</TableCell>
                <TableCell className="text-right">
                  <Money value={paisa(sale.totalPaisa)} />
                </TableCell>
                <TableCell className="text-right">
                  {sale.creditPaisa > 0 ? <Money value={paisa(sale.creditPaisa)} /> : "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {sale.pointsEarned > 0 ? `+${sale.pointsEarned}` : ""}
                  {sale.pointsRedeemed > 0 ? ` −${sale.pointsRedeemed}` : ""}
                  {sale.pointsEarned === 0 && sale.pointsRedeemed === 0 ? "—" : ""}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {meta ? (
        <Pager page={page} total={meta.total} pageSize={meta.pageSize} onPage={setPage} />
      ) : null}
    </div>
  );
}

// Credit --------------------------------------------------------------------------------------------------

function CreditSummary({ customer }: { customer: CustomerDto }) {
  const { can } = useSession();
  const credit = customer.credit;
  if (!credit)
    return (
      <EmptyState
        icon={CreditCard}
        title="No credit account"
        description="This customer pays in full. A credit account lets them buy on baki up to a limit."
        action={
          can("credit.account.manage") ? (
            <Button asChild>
              <Link href={`/credit/${customer.id}`}>
                <Plus aria-hidden />
                Open credit account
              </Link>
            </Button>
          ) : undefined
        }
      />
    );
  return (
    <div className="flex flex-col gap-4">
      {credit.overdueSince ? (
        <Alert tone="warning" title="Overdue">
          A bill has been due since {formatDate(credit.overdueSince)}.
        </Alert>
      ) : null}
      <dl className="grid gap-x-6 gap-y-2 rounded-lg border p-4 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-muted-foreground">Status</dt>
        <dd>
          <Badge tone={CREDIT_TONE[credit.status]}>
            {credit.status === "active"
              ? "Active"
              : credit.status === "hold"
                ? "On hold"
                : "Blocked"}
          </Badge>
        </dd>
        <dt className="text-muted-foreground">Owes</dt>
        <dd className="font-semibold">
          <Money value={paisa(credit.balancePaisa)} />
        </dd>
        <dt className="text-muted-foreground">Limit</dt>
        <dd>
          <Money value={paisa(credit.limitPaisa)} />
        </dd>
      </dl>
      <Button variant="outline" className="self-start" asChild>
        <Link href={`/credit/${customer.id}`}>
          <CreditCard aria-hidden />
          Open the credit account
        </Link>
      </Button>
    </div>
  );
}

/** CUS-01…03: one customer — contact, addresses, points, purchases and credit. */
export function CustomerPage({ id }: { id: string }) {
  const holdActions = useLegalHoldActions();
  const router = useRouter();
  const { can } = useSession();
  const customer = useCustomer(id);
  const mutation = useCustomerMutation();
  const [toggling, setToggling] = useState(false);
  const crumbs = [{ label: "Customers", href: "/customers" }];
  if (customer.isPending || customer.isError)
    return (
      <>
        <PageHeader title="Customer" breadcrumbs={crumbs} />
        {customer.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={customer.error} onRetry={() => void customer.refetch()} />
        )}
      </>
    );
  const data = customer.data;
  const canEdit = can("customer.update");
  return (
    <>
      {data.masked ? (
        <Alert tone="info" title="Some details are hidden" className="mb-4">
          Name and phone are shortened and the history is not shown. Seeing them needs the
          permission to see customers&apos; full details and purchase history.
        </Alert>
      ) : null}
      <DocumentPage
        title={data.name}
        breadcrumbs={[...crumbs, { label: data.code }]}
        status={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge status={data.isActive ? "active" : "inactive"} />
            {/* D-276: known by the number until someone adds a name. */}
            {data.givenName === null && !data.masked ? (
              <Badge tone="neutral">No name yet</Badge>
            ) : null}
            <LegalHoldBadge subjectType="customer" subjectId={data.id} />
          </span>
        }
        facts={[
          { label: "Code", value: <span className="font-mono">{data.code}</span> },
          ...(data.phone ? [{ label: "Mobile", value: formatBdPhone(data.phone) }] : []),
          { label: "Points", value: data.pointsBalance.toLocaleString("en-US") },
          ...(data.tier ? [{ label: "Tier", value: data.tier.name }] : []),
          ...(data.credit
            ? [{ label: "Owes", value: <Money value={paisa(data.credit.balancePaisa)} /> }]
            : []),
        ]}
        primaryAction={
          canEdit ? (
            <Button onClick={() => router.push(`/customers/${data.id}/edit`)}>
              <Pencil aria-hidden />
              Edit
            </Button>
          ) : undefined
        }
        actions={[
          ...(canEdit
            ? [
                data.isActive
                  ? {
                      label: "Deactivate",
                      icon: Ban,
                      destructive: true,
                      onSelect: () => setToggling(true),
                    }
                  : { label: "Reactivate", icon: RotateCcw, onSelect: () => setToggling(true) },
              ]
            : []),
          ...holdActions({
            subjectType: "customer",
            documentType: null,
            subject: { id: data.id, label: `${data.code} · ${data.name}` },
          }),
        ]}
        // Tab order (05 §6b): what the shop does with a customer most, first; the rest under
        // "More": loyalty details, service, consent and privacy last.
        tabs={[
          { value: "overview", label: "Overview", content: <Overview customer={data} /> },
          // Purchase history needs the full customer details (AUTH-14, D-083).
          ...(can("customer.view_details")
            ? [{ value: "purchases", label: "Purchases", content: <Purchases customer={data} /> }]
            : []),
          ...(can("credit.view")
            ? [{ value: "credit", label: "Credit", content: <CreditSummary customer={data} /> }]
            : []),
          { value: "points", label: "Points", content: <Points customer={data} /> },
          // MKT-06: the customer's wallet (store credit): balance, top-up, pay-out, cashback.
          ...(can("wallet.view")
            ? [{ value: "wallet", label: "Wallet", content: <CustomerWallet customer={data} /> }]
            : []),
          ...(can("message.view")
            ? [
                {
                  value: "messages",
                  label: "Messages",
                  content: <CustomerMessages customerId={data.id} />,
                },
              ]
            : []),
          { value: "tier", label: "Tier", content: <CustomerTier customerId={data.id} /> },
          // MKT-07: their code to share, and who brought whom.
          {
            value: "referrals",
            label: "Referrals",
            content: <CustomerReferrals customer={data} />,
          },
          // MKT-11: their buying pattern (the customer 360 view).
          ...(can("customer.view_details")
            ? [
                {
                  value: "insights",
                  label: "Insights",
                  content: <CustomerInsights customerId={data.id} />,
                },
              ]
            : []),
          // SVC-01: the customer's tickets (complaints, return requests, warranty).
          ...(can("ticket.view")
            ? [
                {
                  value: "tickets",
                  label: "Tickets",
                  content: <CustomerTickets customerId={data.id} />,
                },
              ]
            : []),
          // CUS-07: what may be sent to them, by purpose and channel.
          {
            value: "consent",
            label: "Consent",
            content: <CustomerConsents customerId={data.id} customerName={data.name} />,
          },
          ...(can("privacy.view")
            ? [
                {
                  value: "privacy",
                  label: "Privacy",
                  content: <CustomerPrivacy customer={data} />,
                },
              ]
            : []),
        ]}
        timeline={{ entityType: "customer", entityId: data.id }}
      />
      <ConfirmDialog
        open={toggling}
        onOpenChange={setToggling}
        title={data.isActive ? `Deactivate ${data.name}?` : `Reactivate ${data.name}?`}
        description={
          data.isActive
            ? "They can no longer be chosen at the till. Their history, points and credit are kept."
            : "They can be chosen at the till again."
        }
        confirmLabel={data.isActive ? "Deactivate" : "Reactivate"}
        destructive={data.isActive}
        pending={mutation.isPending}
        onConfirm={() =>
          mutation.mutate(
            {
              method: "post",
              path: `/customers/${data.id}/${data.isActive ? "deactivate" : "activate"}`,
            },
            {
              onSuccess: () => {
                setToggling(false);
                toast.success(data.isActive ? "Customer deactivated" : "Customer reactivated");
              },
              onError: (error) => toast.error(errorMessage(error)),
            },
          )
        }
      />
    </>
  );
}

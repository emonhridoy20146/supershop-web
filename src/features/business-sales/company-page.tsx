"use client";

import {
  BEAT_WEEKDAY_LABELS,
  BUYER_ROLE_LABELS,
  BUYER_ROLES,
  paisa,
  uuidv7,
  type BusinessBuyerDto,
  type BusinessCustomerDto,
  type BusinessCustomerStatus,
  type BuyerRole,
} from "@supershop/shared";
import { Pencil, UserPlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DocumentPage } from "@/components/document-page";
import { Choices } from "@/components/form/choices";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { errorMessage } from "@/features/settings/common";
import { addressLine } from "@/features/store/address";
import { formatDate, formatDateTime, formatPhone } from "@/lib/format";
import { useB2bMutation, useBusinessCustomer } from "./api";
import { CompanyStatus, termsText } from "./companies";
import {
  addBuyerBody,
  buyerProblems,
  editBuyerBody,
  emptyBuyer,
  type BuyerForm,
} from "./customer-model";
import { B2B_ROOT } from "./nav";

const LIST = `${B2B_ROOT}/customers`;

/** B2B-01: one company — its terms, addresses, buyers and credit. */
export function CompanyPage({ id }: { id: string }) {
  const query = useBusinessCustomer(id);
  if (!query.data)
    return (
      <>
        <PageHeader title="Company" breadcrumbs={[{ label: "Companies", href: LIST }]} />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  return <CompanyDocument company={query.data} />;
}

const STATUS_MOVES: Readonly<
  Record<BusinessCustomerStatus, readonly { to: BusinessCustomerStatus; label: string }[]>
> = {
  active: [
    { to: "on_hold", label: "Put on hold" },
    { to: "closed", label: "Close the account" },
  ],
  on_hold: [
    { to: "active", label: "Make active" },
    { to: "closed", label: "Close the account" },
  ],
  closed: [{ to: "active", label: "Open again" }],
};

const STATUS_NOTES: Readonly<Record<BusinessCustomerStatus, string>> = {
  active: "They can order again, in the back office and the portal.",
  on_hold: "No new quotes or orders until it is active again. Open orders and challans go on.",
  closed: "No new quotes or orders. Their history and what they owe stay.",
};

function CompanyDocument({ company }: { company: BusinessCustomerDto }) {
  const router = useRouter();
  const { can } = useSession();
  const manage = can("business_customer.manage");
  const mutation = useB2bMutation<BusinessCustomerDto>();
  const [moving, setMoving] = useState<BusinessCustomerStatus | null>(null);
  const [buyer, setBuyer] = useState<BusinessBuyerDto | "new" | null>(null);
  const moves = manage ? STATUS_MOVES[company.status] : [];
  return (
    <>
      <DocumentPage
        title={company.legalName}
        breadcrumbs={[{ label: "Companies", href: LIST }, { label: company.legalName }]}
        status={<CompanyStatus status={company.status} />}
        facts={[
          { label: "Customer", value: `${company.customer.name} (${company.customer.code})` },
          { label: "Terms", value: termsText(company.paymentTermsDays) },
          { label: "Price list", value: company.priceList?.name ?? "Shelf prices" },
          {
            label: "Owes",
            value: company.credit ? <Money value={paisa(company.credit.balancePaisa)} /> : "—",
          },
        ]}
        primaryAction={
          manage ? (
            <Button asChild>
              <Link href={`${LIST}/${company.id}/edit`}>
                <Pencil aria-hidden />
                Edit
              </Link>
            </Button>
          ) : undefined
        }
        actions={[
          ...(can("sales_order.manage")
            ? [
                {
                  label: "New order",
                  onSelect: () =>
                    router.push(`${B2B_ROOT}/orders/new?customerId=${company.customer.id}`),
                },
              ]
            : []),
          ...(can("quote.create")
            ? [
                {
                  label: "New quote",
                  onSelect: () =>
                    router.push(`${B2B_ROOT}/quotes/new?customerId=${company.customer.id}`),
                },
              ]
            : []),
          ...moves.map((move) => ({
            label: move.label,
            destructive: move.to === "closed",
            onSelect: () => setMoving(move.to),
          })),
        ]}
        tabs={[
          {
            value: "details",
            label: "Details",
            content: <CompanyDetails company={company} />,
          },
          {
            value: "buyers",
            label: `Portal buyers (${company.buyers.length})`,
            content: (
              <Buyers
                company={company}
                manage={manage}
                onAdd={() => setBuyer("new")}
                onEdit={setBuyer}
              />
            ),
          },
        ]}
        timeline={{ entityType: "business_customer", entityId: company.id }}
      />
      <ConfirmDialog
        open={moving !== null}
        onOpenChange={(open) => (open ? null : setMoving(null))}
        title={moves.find((move) => move.to === moving)?.label ?? ""}
        description={moving ? STATUS_NOTES[moving] : undefined}
        confirmLabel={moves.find((move) => move.to === moving)?.label ?? "Confirm"}
        destructive={moving === "closed"}
        pending={mutation.isPending}
        onConfirm={() => {
          if (!moving) return;
          mutation.mutate(
            { method: "patch", path: `/b2b/customers/${company.id}`, body: { status: moving } },
            {
              onSuccess: () => {
                toast.success(`${company.legalName} is ${moving.replace("_", " ")}`);
                setMoving(null);
              },
              onError: (error) => toast.error(errorMessage(error)),
            },
          );
        }}
      />
      <Dialog open={buyer !== null} onOpenChange={(open) => (open ? null : setBuyer(null))}>
        <DialogContent>
          {buyer ? (
            <BuyerDialog
              key={buyer === "new" ? "new" : buyer.id}
              company={company}
              buyer={buyer === "new" ? null : buyer}
              onDone={() => setBuyer(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

function CompanyDetails({ company }: { company: BusinessCustomerDto }) {
  const { can } = useSession();
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Legal details</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Fact label="Legal name">{company.legalName}</Fact>
            <Fact label="BIN">{company.bin ?? "—"}</Fact>
            <Fact label="TIN">{company.tin ?? "—"}</Fact>
            <Fact label="Trade licence">
              {company.tradeLicenceNo ?? "—"}
              {company.tradeLicenceExpiresOn
                ? ` · expires ${formatDate(company.tradeLicenceExpiresOn)}`
                : ""}
            </Fact>
            <Fact label="Branch">{`${company.branch.code} · ${company.branch.name}`}</Fact>
            <Fact label="Sales rep">{company.salesRep?.name ?? "—"}</Fact>
          </dl>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Terms and credit</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Fact label="Payment terms">{termsText(company.paymentTermsDays)}</Fact>
            <Fact label="Minimum order">
              <Money value={paisa(company.minOrderPaisa)} />
            </Fact>
            <Fact label="Delivery charge">
              <Money value={paisa(company.deliveryChargePaisa)} />
              {company.freeDeliveryFromPaisa === null ? null : (
                <>
                  {" "}
                  · free from <Money value={paisa(company.freeDeliveryFromPaisa)} />
                </>
              )}
            </Fact>
            <Fact label="Delivery days">
              {company.deliveryWeekdays.length === 0
                ? "Any day"
                : company.deliveryWeekdays.map((day) => BEAT_WEEKDAY_LABELS[day]).join(", ")}
            </Fact>
            {company.credit ? (
              <>
                <Fact label="Credit limit">
                  <Money value={paisa(company.credit.limitPaisa)} />
                </Fact>
                <Fact label="Available">
                  <Money value={paisa(company.credit.availablePaisa)} />
                </Fact>
              </>
            ) : null}
          </dl>
          <CreditNote company={company} canOpen={can("credit.view")} />
        </CardContent>
      </Card>
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle className="text-base">Delivery addresses</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-3 sm:grid-cols-2" aria-label="Delivery addresses">
            {company.addresses.map((row) => (
              <li key={row.id} className="flex flex-col gap-1 rounded-lg border p-3 text-sm">
                <span className="flex items-center gap-2 font-medium">
                  {row.label}
                  {row.isDefault ? <Badge tone="primary">Default</Badge> : null}
                </span>
                <span>{addressLine(row.address)}</span>
                {row.contactName || row.contactPhone ? (
                  <span className="text-muted-foreground">
                    {[row.contactName, row.contactPhone ? formatPhone(row.contactPhone) : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      {company.notes ? (
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Notes</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm whitespace-pre-line">{company.notes}</p>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

/** B2B-05: orders on terms need a credit account that allows business sales. */
function CreditNote({ company, canOpen }: { company: BusinessCustomerDto; canOpen: boolean }) {
  const link = canOpen ? (
    <Link href={`/credit/${company.customer.id}`} className="font-medium underline">
      {company.credit ? "Open the credit account" : "Open a credit account"}
    </Link>
  ) : null;
  if (company.paymentTermsDays === 0) return null;
  if (!company.credit)
    return (
      <Alert tone="warning" title="No credit account">
        Orders on {termsText(company.paymentTermsDays)} terms need one that allows business sales.{" "}
        {link}
      </Alert>
    );
  if (!company.credit.allowsB2b)
    return (
      <Alert tone="warning" title="Credit does not cover business sales">
        Allow business sales on the credit account before confirming orders on terms. {link}
      </Alert>
    );
  return link ? <p className="text-sm">{link}</p> : null;
}

function Buyers({
  company,
  manage,
  onAdd,
  onEdit,
}: {
  company: BusinessCustomerDto;
  manage: boolean;
  onAdd: () => void;
  onEdit: (buyer: BusinessBuyerDto) => void;
}) {
  const add = manage ? (
    <Button onClick={onAdd}>
      <UserPlus aria-hidden />
      Add a buyer
    </Button>
  ) : undefined;
  if (company.buyers.length === 0)
    return (
      <EmptyState
        icon={UserPlus}
        title="No portal buyers"
        description="Buyers sign in to the business portal with their mobile number to order, approve orders and see invoices."
        action={add}
      />
    );
  return (
    <div className="flex flex-col gap-3">
      {add ? <div className="flex justify-end">{add}</div> : null}
      <ul className="grid gap-3 sm:grid-cols-2" aria-label="Portal buyers">
        {company.buyers.map((buyer) => (
          <li key={buyer.id} className="flex flex-col gap-2 rounded-lg border p-3 text-sm">
            <span className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium">{buyer.name}</span>
              <Badge tone={buyer.isActive ? "success" : "neutral"}>
                {buyer.isActive ? "Active" : "Off"}
              </Badge>
            </span>
            <span className="text-muted-foreground">
              {formatPhone(buyer.phone)}
              {buyer.email ? ` · ${buyer.email}` : ""}
            </span>
            <span>{BUYER_ROLE_LABELS[buyer.role]}</span>
            <span className="text-xs text-muted-foreground">
              {buyer.lastLoginAt
                ? `Last signed in ${formatDateTime(buyer.lastLoginAt)}`
                : "Never signed in"}
            </span>
            {manage ? (
              <Button
                variant="outline"
                size="sm"
                className="self-start"
                onClick={() => onEdit(buyer)}
                aria-label={`Edit ${buyer.name}`}
              >
                Edit
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

const ROLE_SHORT: Readonly<Record<BuyerRole, string>> = {
  buyer: "Buyer",
  approver: "Approver",
  finance: "Finance",
};

function BuyerDialog({
  company,
  buyer,
  onDone,
}: {
  company: BusinessCustomerDto;
  buyer: BusinessBuyerDto | null;
  onDone: () => void;
}) {
  const mutation = useB2bMutation<BusinessCustomerDto>();
  const [id] = useState(uuidv7);
  const [form, setForm] = useState<BuyerForm>(
    buyer
      ? { name: buyer.name, phone: buyer.phone, email: buyer.email ?? "", role: buyer.role }
      : emptyBuyer,
  );
  const [tried, setTried] = useState(false);
  const adding = buyer === null;
  const problems = buyerProblems(form, adding);
  const shown = (key: string) => (tried ? problems[key] : undefined);
  const set = (patch: Partial<BuyerForm>) => setForm((current) => ({ ...current, ...patch }));
  const save = (body: object, message: string) =>
    mutation.mutate(
      {
        method: adding ? "post" : "patch",
        path: adding
          ? `/b2b/customers/${company.id}/buyers`
          : `/b2b/customers/${company.id}/buyers/${buyer.id}`,
        body,
      },
      {
        onSuccess: () => {
          toast.success(message);
          onDone();
        },
      },
    );
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(problems).length > 0) return;
        save(
          adding ? addBuyerBody(form, id) : editBuyerBody(form),
          adding ? `${form.name.trim()} can sign in to the portal` : "Buyer saved",
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>{adding ? "Add a portal buyer" : `Edit ${buyer.name}`}</DialogTitle>
        <DialogDescription>
          {adding
            ? `They sign in to the business portal for ${company.legalName} with a code sent to their mobile.`
            : "The mobile number they sign in with stays the same."}
        </DialogDescription>
      </DialogHeader>
      <Field id="buyer-name" label="Name" required error={shown("name")}>
        <Input
          id="buyer-name"
          value={form.name}
          onChange={(event) => set({ name: event.target.value })}
          aria-invalid={shown("name") ? true : undefined}
        />
      </Field>
      {adding ? (
        <Field id="buyer-phone" label="Mobile number" required error={shown("phone")}>
          <Input
            id="buyer-phone"
            value={form.phone}
            inputMode="tel"
            placeholder="01XXXXXXXXX"
            onChange={(event) => set({ phone: event.target.value })}
            aria-invalid={shown("phone") ? true : undefined}
          />
        </Field>
      ) : null}
      <Field id="buyer-email" label="Email" error={shown("email")}>
        <Input
          id="buyer-email"
          type="email"
          value={form.email}
          onChange={(event) => set({ email: event.target.value })}
          aria-invalid={shown("email") ? true : undefined}
        />
      </Field>
      <Choices<BuyerRole>
        name="buyer-role"
        legend="What they may do"
        value={form.role}
        onChange={(role) => set({ role })}
        columns=""
        options={BUYER_ROLES.map((role) => ({
          value: role,
          label: ROLE_SHORT[role],
          note: BUYER_ROLE_LABELS[role],
        }))}
      />
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter className="flex-wrap gap-2">
        {buyer ? (
          <Button
            type="button"
            variant="outline"
            disabled={mutation.isPending}
            onClick={() =>
              save(
                { isActive: !buyer.isActive },
                buyer.isActive
                  ? `${buyer.name} can no longer sign in`
                  : `${buyer.name} can sign in again`,
              )
            }
          >
            {buyer.isActive ? "Turn off sign-in" : "Allow sign-in again"}
          </Button>
        ) : null}
        <Button type="submit" disabled={mutation.isPending}>
          {buyerSubmitLabel(mutation.isPending, adding)}
        </Button>
      </DialogFooter>
    </form>
  );
}

function buyerSubmitLabel(pending: boolean, adding: boolean): string {
  if (pending) return "Saving…";
  return adding ? "Add buyer" : "Save buyer";
}

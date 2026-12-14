"use client";

import {
  BEAT_WEEKDAY_LABELS,
  BEAT_WEEKDAYS,
  uuidv7,
  type BeatWeekday,
  type BusinessCustomerDto,
  type CustomerDto,
  type UserListItemDto,
} from "@supershop/shared";
import { MapPinPlus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { EntityPicker, CREATE_CUSTOMER } from "@/components/entity-picker";
import { Choices } from "@/components/form/choices";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { errorMessage, useAllBranches } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { AddressFields, type AddressInput } from "@/features/store/address";
import { searchCustomers } from "@/features/stored-value/api";
import { api, ApiError } from "@/lib/api";
import { useActivePriceLists, useB2bMutation, useBusinessCustomer } from "./api";
import {
  companyFields,
  companyForm,
  companyProblems,
  createCompanyBody,
  emptyCompany,
  makeDefault,
  newAddressRow,
  removeAddress,
  type AddressRow,
  type CompanyForm,
} from "./customer-model";
import { B2B_ROOT } from "./nav";

const USER_PICKER_SIZE = 20;
const MAX_ADDRESSES = 20;

const searchUsers = async (q: string) =>
  (
    await api.list<UserListItemDto>("/users", {
      query: { q, status: "active", pageSize: USER_PICKER_SIZE, sort: "name" },
    })
  ).data;

const ADDRESS_PARTS: readonly (keyof AddressInput)[] = [
  "line",
  "area",
  "upazila",
  "district",
  "division",
  "postcode",
  "landmark",
];

/** B2B-01, B2B-08: the company's legal details, who serves it, its terms and addresses. */
function CompanyFormView({ company }: { company?: BusinessCustomerDto }) {
  const router = useRouter();
  const { activeBranch, me } = useSession();
  const branches = useAllBranches("active");
  const priceLists = useActivePriceLists();
  const mutation = useB2bMutation<BusinessCustomerDto>();
  const [newCustomerId] = useState(uuidv7);
  const [form, setForm] = useState<CompanyForm>(() =>
    company ? companyForm(company) : emptyCompany(activeBranch?.id ?? me.branches[0]?.id ?? ""),
  );
  const [tried, setTried] = useState(false);
  const [touched, setTouched] = useState(false);
  const [saved, setSaved] = useState(false);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const problems = companyProblems(form);
  const shown = (key: string) => (tried ? problems[key] : undefined) ?? serverErrors[key];
  const set = (patch: Partial<CompanyForm>) => {
    setTouched(true);
    setForm((current) => ({ ...current, ...patch }));
  };
  const setAddress = (id: string, patch: Partial<AddressRow>) =>
    set({ addresses: form.addresses.map((row) => (row.id === id ? { ...row, ...patch } : row)) });
  const back = company ? `${B2B_ROOT}/customers/${company.id}` : `${B2B_ROOT}/customers`;

  const submit = () => {
    setTried(true);
    setServerErrors({});
    if (Object.keys(problems).length > 0) {
      setFormError("Check the fields marked in red.");
      return;
    }
    setFormError(null);
    const request = company
      ? {
          method: "patch" as const,
          path: `/b2b/customers/${company.id}`,
          body: companyFields(form),
        }
      : {
          method: "post" as const,
          path: "/b2b/customers",
          body: createCompanyBody(form, newCustomerId),
        };
    mutation.mutate(request, {
      onSuccess: (saved) => {
        setSaved(true);
        toast.success(company ? "Company saved" : `${saved.legalName} added`);
        router.push(`${B2B_ROOT}/customers/${saved.id}`);
      },
      onError: (error) => {
        if (error instanceof ApiError)
          setServerErrors(
            Object.fromEntries(error.fieldErrors.map((issue) => [issue.path, issue.message])),
          );
        setFormError(errorMessage(error));
      },
    });
  };

  return (
    <FormLayout
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      dirty={touched && !saved}
      pending={mutation.isPending}
      submitLabel={company ? "Save company" : "Add company"}
      onCancel={() => router.push(back)}
      error={<FormError message={formError} />}
    >
      <FormSection
        title="Customer record"
        description="The company buys as a customer of the shop: its sales, credit account and statements sit on that record."
      >
        {company ? (
          <p className="text-sm md:col-span-2">
            {company.customer.name} <span className="font-mono">({company.customer.code})</span>
          </p>
        ) : (
          <>
            <div className="md:col-span-2">
              <Choices<CompanyForm["customerMode"]>
                name="company-customer-mode"
                legend="Trades as"
                value={form.customerMode}
                onChange={(customerMode) => set({ customerMode })}
                columns="sm:grid-cols-2"
                options={[
                  { value: "new", label: "A new customer", note: "Made with the company." },
                  {
                    value: "existing",
                    label: "A customer the shop has",
                    note: "Keeps their history and credit.",
                  },
                ]}
              />
            </div>
            {form.customerMode === "existing" ? (
              <Field id="company-customer" label="Customer" required error={shown("customer")}>
                <EntityPicker<CustomerDto>
                  create={CREATE_CUSTOMER}
                  id="company-customer"
                  value={null}
                  onChange={(customer) =>
                    set({ existing: customer ? { id: customer.id, name: customer.name } : null })
                  }
                  search={searchCustomers}
                  getKey={(customer) => customer.id}
                  renderOption={(customer) => (
                    <span className="flex flex-col">
                      <span>{customer.name}</span>
                      <span className="font-mono text-xs text-muted-foreground">
                        {customer.code}
                        {customer.phone ? ` · ${customer.phone}` : ""}
                      </span>
                    </span>
                  )}
                  renderValue={(customer) => customer.name}
                  placeholder={form.existing?.name ?? "Search name, phone or code"}
                  queryKey={["customers", "search"]}
                  invalid={Boolean(shown("customer"))}
                />
              </Field>
            ) : (
              <>
                <Field
                  id="company-new-name"
                  label="Name at the shop"
                  required
                  error={shown("newName")}
                >
                  <Input
                    id="company-new-name"
                    value={form.newName}
                    onChange={(event) => set({ newName: event.target.value })}
                    aria-invalid={shown("newName") ? true : undefined}
                  />
                </Field>
                <Field id="company-new-phone" label="Mobile number" error={shown("newPhone")}>
                  <Input
                    id="company-new-phone"
                    value={form.newPhone}
                    inputMode="tel"
                    placeholder="01XXXXXXXXX"
                    onChange={(event) => set({ newPhone: event.target.value })}
                    aria-invalid={shown("newPhone") ? true : undefined}
                  />
                </Field>
              </>
            )}
          </>
        )}
      </FormSection>

      <FormSection
        title="Company"
        description="As on the trade licence and VAT registration: printed on challans and tax invoices."
      >
        <Field id="company-legal-name" label="Legal name" required error={shown("legalName")}>
          <Input
            id="company-legal-name"
            value={form.legalName}
            onChange={(event) => set({ legalName: event.target.value })}
            aria-invalid={shown("legalName") ? true : undefined}
          />
        </Field>
        <Field id="company-bin" label="BIN" hint="VAT registration number." error={shown("bin")}>
          <Input
            id="company-bin"
            value={form.bin}
            inputMode="numeric"
            onChange={(event) => set({ bin: event.target.value })}
            aria-invalid={shown("bin") ? true : undefined}
          />
        </Field>
        <Field id="company-tin" label="TIN" error={shown("tin")}>
          <Input
            id="company-tin"
            value={form.tin}
            inputMode="numeric"
            onChange={(event) => set({ tin: event.target.value })}
            aria-invalid={shown("tin") ? true : undefined}
          />
        </Field>
        <Field id="company-licence" label="Trade licence no." error={shown("tradeLicenceNo")}>
          <Input
            id="company-licence"
            value={form.tradeLicenceNo}
            onChange={(event) => set({ tradeLicenceNo: event.target.value })}
          />
        </Field>
        <Field
          id="company-licence-expiry"
          label="Trade licence expires"
          error={shown("tradeLicenceExpiresOn")}
        >
          <Input
            id="company-licence-expiry"
            type="date"
            value={form.tradeLicenceExpiresOn}
            onChange={(event) => set({ tradeLicenceExpiresOn: event.target.value })}
          />
        </Field>
      </FormSection>

      <FormSection title="Who serves them" description="The branch's stock fills their orders.">
        <Field id="company-branch" label="Branch" required error={shown("branchId")}>
          <SelectControl
            id="company-branch"
            value={form.branchId}
            onChange={(branchId) => set({ branchId })}
            placeholder="Choose a branch"
            options={(branches.data ?? []).map((branch) => ({
              value: branch.id,
              label: `${branch.code} · ${branch.name}`,
            }))}
          />
        </Field>
        <Field
          id="company-rep"
          label="Sales rep"
          hint="Sees the company on their beat and takes its orders."
          error={shown("salesRepId")}
        >
          <EntityPicker<UserListItemDto>
            id="company-rep"
            value={null}
            onChange={(user) => set({ salesRep: user ? { id: user.id, name: user.name } : null })}
            search={searchUsers}
            getKey={(user) => user.id}
            renderOption={(user) => user.name}
            renderValue={(user) => user.name}
            placeholder={form.salesRep?.name ?? "No sales rep"}
            queryKey={["users", "search"]}
          />
        </Field>
        <Field
          id="company-price-list"
          label="Price list"
          hint="Without one they pay shelf prices."
          error={shown("priceListId")}
        >
          <SelectControl
            id="company-price-list"
            value={form.priceListId}
            onChange={(priceListId) => set({ priceListId })}
            placeholder="Shelf prices"
            noneLabel="Shelf prices"
            options={(priceLists.data ?? []).map((list) => ({ value: list.id, label: list.name }))}
          />
        </Field>
      </FormSection>

      <FormSection
        title="Terms"
        description="Payment days start at each tax invoice. Orders below the minimum are refused."
      >
        <Field
          id="company-terms"
          label="Payment terms (days)"
          required
          hint="0 means they pay on delivery."
          error={shown("paymentTermsDays")}
        >
          <Input
            id="company-terms"
            inputMode="numeric"
            value={form.paymentTermsDays}
            onChange={(event) => set({ paymentTermsDays: event.target.value })}
            aria-invalid={shown("paymentTermsDays") ? true : undefined}
          />
        </Field>
        <Field id="company-min-order" label="Minimum order" error={shown("minOrderPaisa")}>
          <MoneyInput
            id="company-min-order"
            value={form.minOrder}
            onChange={(minOrder) => set({ minOrder })}
          />
        </Field>
        <Field
          id="company-delivery-charge"
          label="Delivery charge"
          hint="Added to each challan's invoice."
          error={shown("deliveryChargePaisa")}
        >
          <MoneyInput
            id="company-delivery-charge"
            value={form.deliveryCharge}
            onChange={(deliveryCharge) => set({ deliveryCharge })}
          />
        </Field>
        <Field
          id="company-free-from"
          label="Free delivery from"
          hint="Leave empty to always charge."
          error={shown("freeDeliveryFromPaisa")}
        >
          <MoneyInput
            id="company-free-from"
            value={form.freeDeliveryFrom}
            onChange={(freeDeliveryFrom) => set({ freeDeliveryFrom })}
          />
        </Field>
        <fieldset className="flex flex-col gap-2 md:col-span-2">
          <legend className="text-sm font-medium">Delivery days</legend>
          <p className="text-xs text-muted-foreground">None ticked means any day.</p>
          <div className="flex flex-wrap gap-3">
            {BEAT_WEEKDAYS.map((day) => (
              <label key={day} className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={form.deliveryWeekdays.includes(day)}
                  onCheckedChange={(checked) =>
                    set({
                      deliveryWeekdays: toggleDay(form.deliveryWeekdays, day, checked === true),
                    })
                  }
                />
                {BEAT_WEEKDAY_LABELS[day]}
              </label>
            ))}
          </div>
        </fieldset>
      </FormSection>

      <FormSection
        title="Delivery addresses"
        description="Challans go to the address on the order; the default one is chosen first."
      >
        <div className="flex flex-col gap-4 md:col-span-2">
          {shown("addresses") ? (
            <p className="text-sm font-medium text-destructive-strong">{shown("addresses")}</p>
          ) : null}
          {form.addresses.map((row, index) => (
            <AddressCard
              key={row.id}
              row={row}
              index={index}
              shown={shown}
              canRemove={form.addresses.length > 1}
              onChange={(patch) => setAddress(row.id, patch)}
              onDefault={() => set({ addresses: makeDefault(form.addresses, row.id) })}
              onRemove={() => set({ addresses: removeAddress(form.addresses, row.id) })}
            />
          ))}
          {form.addresses.length < MAX_ADDRESSES ? (
            <Button
              type="button"
              variant="outline"
              className="self-start"
              onClick={() => set({ addresses: [...form.addresses, newAddressRow(false)] })}
            >
              <MapPinPlus aria-hidden />
              Add an address
            </Button>
          ) : null}
        </div>
      </FormSection>

      <FormSection title="Notes">
        <Field id="company-notes" label="Notes" className="md:col-span-2">
          <Textarea
            id="company-notes"
            rows={2}
            value={form.notes}
            onChange={(event) => set({ notes: event.target.value })}
          />
        </Field>
      </FormSection>
    </FormLayout>
  );
}

function toggleDay(days: readonly BeatWeekday[], day: BeatWeekday, on: boolean): BeatWeekday[] {
  const others = days.filter((entry) => entry !== day);
  return on ? BEAT_WEEKDAYS.filter((entry) => entry === day || others.includes(entry)) : others;
}

function AddressCard({
  row,
  index,
  shown,
  canRemove,
  onChange,
  onDefault,
  onRemove,
}: {
  row: AddressRow;
  index: number;
  shown: (key: string) => string | undefined;
  canRemove: boolean;
  onChange: (patch: Partial<AddressRow>) => void;
  onDefault: () => void;
  onRemove: () => void;
}) {
  const key = (part: string) => `address.${index}.${part}`;
  const title = row.label.trim() || `Address ${index + 1}`;
  return (
    <section className="flex flex-col gap-3 rounded-lg border p-4" aria-label={title}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="radio"
            name="company-default-address"
            checked={row.isDefault}
            onChange={onDefault}
            className="accent-primary"
          />
          Default address
        </label>
        {canRemove ? (
          <Button type="button" variant="ghost" size="sm" onClick={onRemove}>
            <Trash2 aria-hidden />
            Remove {title}
          </Button>
        ) : null}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          id={`company-address-${index}-label`}
          label="Name"
          required
          error={shown(key("label"))}
        >
          <Input
            id={`company-address-${index}-label`}
            value={row.label}
            placeholder="Shop, warehouse, head office"
            onChange={(event) => onChange({ label: event.target.value })}
            aria-invalid={shown(key("label")) ? true : undefined}
          />
        </Field>
      </div>
      <AddressFields
        prefix={`company-address-${index}`}
        value={row.address}
        onChange={(address) => onChange({ address })}
        problem={(part) => (ADDRESS_PARTS.includes(part) ? shown(key(part)) : undefined)}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id={`company-address-${index}-contact`} label="Contact at this address">
          <Input
            id={`company-address-${index}-contact`}
            value={row.contactName}
            onChange={(event) => onChange({ contactName: event.target.value })}
          />
        </Field>
        <Field
          id={`company-address-${index}-phone`}
          label="Contact's phone"
          error={shown(key("contactPhone"))}
        >
          <Input
            id={`company-address-${index}-phone`}
            value={row.contactPhone}
            inputMode="tel"
            onChange={(event) => onChange({ contactPhone: event.target.value })}
          />
        </Field>
      </div>
    </section>
  );
}

export function CompanyNew() {
  return (
    <>
      <PageHeader
        title="Add company"
        breadcrumbs={[{ label: "Companies", href: `${B2B_ROOT}/customers` }, { label: "Add" }]}
      />
      <CompanyFormView />
    </>
  );
}

export function CompanyEdit({ id }: { id: string }) {
  const query = useBusinessCustomer(id);
  const crumbs = [{ label: "Companies", href: `${B2B_ROOT}/customers` }];
  if (!query.data)
    return (
      <>
        <PageHeader title="Edit company" breadcrumbs={crumbs} />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  return (
    <>
      <PageHeader
        title={`Edit ${query.data.legalName}`}
        breadcrumbs={[
          ...crumbs,
          { label: query.data.legalName, href: `${B2B_ROOT}/customers/${id}` },
          { label: "Edit" },
        ]}
      />
      <CompanyFormView company={query.data} />
    </>
  );
}

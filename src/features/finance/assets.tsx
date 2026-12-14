"use client";

import {
  businessDateOf,
  DEPRECIATION_BOOKS,
  DEPRECIATION_METHODS,
  paisa,
  uuidv7,
  type DepreciationBook,
  type DepreciationMethod,
  type DepreciationRunDto,
  type FixedAssetDto,
  type Paisa,
  type SupplierListItemDto,
  type SupplierRefDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Ban, CalendarCheck, Landmark, Pencil, Plus, Sofa } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { EntityPicker, CREATE_SUPPLIER } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { SectionTabs } from "@/components/section-tabs";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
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
import { searchSuppliers } from "@/features/procurement/api";
import { errorMessage } from "@/features/settings/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api, ApiError } from "@/lib/api";
import { formatDate, formatDateTime, formatPercent } from "@/lib/format";
import {
  ASSET_STATUS,
  assetBody,
  DEPRECIATION_BOOK_LABELS,
  DEPRECIATION_METHOD_LABELS,
  depreciationPreview,
  lifeText,
  monthLabel,
  monthOf,
  previousMonth,
  type AssetDraft,
} from "./assets-model";
import {
  detailedError,
  financeKeys,
  LedgerAccountSelect,
  MoneyAccountSelect,
  useFinanceMutation,
} from "./common";

const route = (id: string) => `/accounting/assets/${id}`;
const runRoute = (id: string) => `/accounting/assets/depreciation/${id}`;

export function AssetsNav() {
  return (
    <SectionTabs
      label="Fixed assets"
      tabs={[
        {
          href: "/accounting/assets",
          label: "Assets",
          icon: Sofa,
          match: (pathname) => !pathname.startsWith("/accounting/assets/depreciation"),
        },
        {
          href: "/accounting/assets/depreciation",
          label: "Depreciation runs",
          icon: CalendarCheck,
        },
      ]}
    />
  );
}

function methodText(asset: Pick<FixedAssetDto, "method" | "lifeMonths" | "rateBp">): string {
  return asset.method === "straight_line"
    ? `Straight line over ${lifeText(asset.lifeMonths)}`
    : `Reducing balance at ${formatPercent(asset.rateBp ?? 0)} a year`;
}

/** FIN-02: the register of fixed assets with their book values. */
export function AssetsList() {
  const { can } = useSession();
  const router = useRouter();
  const screen = useListScreen<FixedAssetDto>({
    screen: "accounting.assets",
    path: "/fixed-assets",
    queryKey: (query) => financeKeys.list("assets", query),
    sort: "code",
    filters: { status: "active" },
  });
  const { state, update } = screen;
  const columns: ColumnDef<FixedAssetDto>[] = [
    {
      id: "code",
      header: "Code",
      cell: ({ row }) => (
        <Link href={route(row.original.id)} className="font-mono font-medium hover:underline">
          {row.original.code}
        </Link>
      ),
      meta: { label: "Code", sortField: "code", csv: (entry) => entry.code },
    },
    {
      id: "name",
      header: "Asset",
      cell: ({ row }) => (
        <span className="flex flex-col">
          <span>{row.original.name}</span>
          <span className="text-xs text-muted-foreground">{row.original.category}</span>
        </span>
      ),
      meta: { label: "Asset", sortField: "name", csv: (entry) => entry.name },
    },
    {
      id: "branch",
      header: "Branch",
      cell: ({ row }) => row.original.branch.code,
      meta: { label: "Branch", lowPriority: true, csv: (entry) => entry.branch.code },
    },
    {
      id: "acquired",
      header: "Bought",
      cell: ({ row }) => formatDate(row.original.acquiredOn),
      meta: { label: "Bought", sortField: "acquiredOn", csv: (entry) => entry.acquiredOn },
    },
    {
      id: "cost",
      header: "Cost",
      cell: ({ row }) => <Money value={paisa(row.original.costPaisa)} />,
      meta: { label: "Cost", align: "right", csv: (entry) => entry.costPaisa / 100 },
    },
    {
      id: "book",
      header: "Book value",
      cell: ({ row }) => (
        <Money value={paisa(row.original.accounting.bookValuePaisa)} className="font-medium" />
      ),
      meta: {
        label: "Book value",
        align: "right",
        csv: (entry) => entry.accounting.bookValuePaisa / 100,
      },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => {
        const style = ASSET_STATUS[row.original.status];
        return <StatusBadge status={style.status} label={style.label} />;
      },
      meta: { label: "Status", csv: (entry) => ASSET_STATUS[entry.status].label },
    },
  ];
  return (
    <>
      <PageHeader
        title="Fixed assets"
        description="Furniture, fridges, racks, vehicles and computers the business owns, depreciated each month."
        primaryAction={
          can("asset.manage") ? (
            <Button asChild>
              <Link href="/accounting/assets/new">
                <Plus aria-hidden />
                New asset
              </Link>
            </Button>
          ) : undefined
        }
      />
      <AssetsNav />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(entry) => entry.id}
        onOpen={(entry) => router.push(route(entry.id))}
        caption="Fixed assets"
        exportName="fixed-assets"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search code or name",
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status || "any",
                options: [
                  { value: "any", label: "Any status" },
                  ...Object.entries(ASSET_STATUS).map(([value, style]) => ({
                    value,
                    label: style.label,
                  })),
                ],
                onChange: (value) => update({ status: value === "any" ? "" : value }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(entry) => {
          const style = ASSET_STATUS[entry.status];
          return (
            <div className="flex flex-col gap-1">
              <div className="flex items-start justify-between gap-2">
                <span className="font-medium">{entry.name}</span>
                <StatusBadge status={style.status} label={style.label} />
              </div>
              <span className="text-sm">
                <span className="font-mono">{entry.code}</span> · {entry.category} ·{" "}
                {entry.branch.code}
              </span>
              <span className="text-sm text-muted-foreground">
                Cost <Money value={paisa(entry.costPaisa)} /> · book{" "}
                <Money value={paisa(entry.accounting.bookValuePaisa)} />
              </span>
            </div>
          );
        }}
        empty={
          <EmptyState
            icon={Sofa}
            title={screen.filtered ? "No assets match" : "No fixed assets yet"}
            description="Register what the business owns — bought now, or already in use at go-live — so it is depreciated in the accounts."
          />
        }
      />
    </>
  );
}

function emptyAsset(branchId: string): AssetDraft {
  return {
    code: "",
    name: "",
    category: "",
    branchId,
    acquiredOn: businessDateOf(new Date()),
    cost: null,
    salvage: null,
    method: "straight_line",
    lifeMonths: "60",
    rate: "",
    taxBook: false,
    taxMethod: "reducing_balance",
    taxRate: "",
    taxCap: null,
    assetAccountId: "",
    serialNo: "",
    note: "",
    funding: "cash",
    supplierId: "",
    cashAccountId: "",
  };
}

/** FIN-02, FIN-14: register an asset, how it was paid for, and how it depreciates. */
export function AssetForm() {
  const router = useRouter();
  const { activeBranch, me } = useSession();
  const mutation = useFinanceMutation<FixedAssetDto>();
  const [id] = useState(uuidv7);
  const [draft, setDraft] = useState<AssetDraft>(() => emptyAsset(activeBranch?.id ?? ""));
  const [supplier, setSupplier] = useState<SupplierRefDto | null>(null);
  const [problem, setProblem] = useState<{ field: string; message: string } | null>(null);
  const [touched, setTouched] = useState(false);
  const [saved, setSaved] = useState(false);
  const change = (patch: Partial<AssetDraft>) => {
    setTouched(true);
    setProblem(null);
    setDraft((current) => ({ ...current, ...patch }));
  };
  const errorFor = (field: string) => (problem?.field === field ? problem.message : undefined);
  const result = assetBody(draft);
  const preview = "body" in result ? depreciationPreview(result.body) : null;
  return (
    <>
      <PageHeader
        title="New fixed asset"
        breadcrumbs={[{ label: "Fixed assets", href: "/accounting/assets" }, { label: "New" }]}
      />
      <FormLayout
        onSubmit={(event) => {
          event.preventDefault();
          if ("problem" in result) return setProblem(result.problem);
          mutation.mutate(
            { method: "post", path: "/fixed-assets", body: { id, ...result.body } },
            {
              onSuccess: (asset) => {
                setSaved(true);
                toast.success(`${asset.code} registered`);
                router.push(route(asset.id));
              },
              onError: (failure) => {
                const issue = failure instanceof ApiError ? failure.fieldErrors[0] : undefined;
                setProblem(
                  issue
                    ? { field: issue.path, message: issue.message }
                    : { field: "", message: errorMessage(failure) },
                );
              },
            },
          );
        }}
        dirty={touched && !saved}
        pending={mutation.isPending}
        submitLabel="Register asset"
        onCancel={() => router.back()}
        error={<FormError message={problem && problem.field === "" ? problem.message : null} />}
      >
        <FormSection title="The asset">
          <Field id="asset-code" label="Code" required error={errorFor("code")}>
            <Input
              id="asset-code"
              value={draft.code}
              maxLength={30}
              placeholder="e.g. FA-0012"
              onChange={(event) => change({ code: event.target.value })}
            />
          </Field>
          <Field id="asset-name" label="Name" required error={errorFor("name")}>
            <Input
              id="asset-name"
              value={draft.name}
              maxLength={160}
              placeholder="e.g. Display chiller, 2 door"
              onChange={(event) => change({ name: event.target.value })}
            />
          </Field>
          <Field id="asset-category" label="Category" required error={errorFor("category")}>
            <Input
              id="asset-category"
              value={draft.category}
              maxLength={60}
              placeholder="Furniture, Refrigeration, Vehicles…"
              onChange={(event) => change({ category: event.target.value })}
            />
          </Field>
          <Field id="asset-branch" label="Used at" required error={errorFor("branchId")}>
            <SelectControl
              id="asset-branch"
              value={draft.branchId}
              onChange={(branchId) => change({ branchId, cashAccountId: "" })}
              placeholder="Choose the branch"
              options={me.branches.map((branch) => ({
                value: branch.id,
                label: `${branch.code} · ${branch.name}`,
              }))}
            />
          </Field>
          <Field id="asset-serial" label="Serial number" hint="Optional">
            <Input
              id="asset-serial"
              value={draft.serialNo}
              maxLength={80}
              onChange={(event) => change({ serialNo: event.target.value })}
            />
          </Field>
          <Field id="asset-account" label="Asset account">
            <LedgerAccountSelect
              id="asset-account"
              type="asset"
              value={draft.assetAccountId}
              onChange={(assetAccountId) => change({ assetAccountId })}
              defaultLabel="1700 · Fixed assets (usual)"
            />
          </Field>
        </FormSection>
        <FormSection
          title="Purchase"
          description="Amounts, dates and methods are fixed once recorded; a mistake is written off and the asset entered again."
        >
          <Field id="asset-acquired" label="Bought on" required error={errorFor("acquiredOn")}>
            <Input
              id="asset-acquired"
              type="date"
              value={draft.acquiredOn}
              max={businessDateOf(new Date())}
              onChange={(event) => change({ acquiredOn: event.target.value })}
            />
          </Field>
          <Field id="asset-cost" label="Cost" required error={errorFor("cost")}>
            <MoneyInput id="asset-cost" value={draft.cost} onChange={(cost) => change({ cost })} />
          </Field>
          <Field id="asset-funding" label="Paid" required>
            <SelectControl
              id="asset-funding"
              value={draft.funding}
              onChange={(funding) => change({ funding: funding as AssetDraft["funding"] })}
              placeholder="Choose"
              options={[
                { value: "cash", label: "From a safe, bank or wallet" },
                { value: "supplier", label: "On credit from a supplier" },
                { value: "capital", label: "By the owner (or owned at go-live)" },
              ]}
            />
          </Field>
          {draft.funding === "cash" ? (
            <Field id="asset-cash" label="Paid from" required error={errorFor("cashAccountId")}>
              <MoneyAccountSelect
                id="asset-cash"
                branchId={draft.branchId || undefined}
                value={draft.cashAccountId}
                onChange={(cashAccountId) => change({ cashAccountId })}
                invalid={Boolean(errorFor("cashAccountId"))}
              />
            </Field>
          ) : draft.funding === "supplier" ? (
            <Field id="asset-supplier" label="Supplier" required error={errorFor("supplierId")}>
              <EntityPicker<SupplierListItemDto | SupplierRefDto>
                create={CREATE_SUPPLIER}
                id="asset-supplier"
                value={supplier}
                onChange={(value) => {
                  setSupplier(value ? { id: value.id, code: value.code, name: value.name } : null);
                  change({ supplierId: value?.id ?? "" });
                }}
                search={searchSuppliers}
                getKey={(value) => value.id}
                renderOption={(value) => (
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate">{value.name}</span>
                    <span className="font-mono text-xs text-muted-foreground">{value.code}</span>
                  </span>
                )}
                renderValue={(value) => value.name}
                placeholder="Search suppliers"
                queryKey={["procurement", "suppliers", "search"]}
              />
            </Field>
          ) : null}
        </FormSection>
        <FormSection
          title="Depreciation in the accounts"
          description="From the month it was bought, a full month."
        >
          <Field id="asset-method" label="Method" required>
            <SelectControl
              id="asset-method"
              value={draft.method}
              onChange={(method) => change({ method: method as DepreciationMethod })}
              placeholder="Choose"
              options={DEPRECIATION_METHODS.map((value) => ({
                value,
                label: DEPRECIATION_METHOD_LABELS[value],
              }))}
            />
          </Field>
          <Field
            id="asset-life"
            label="Useful life (months)"
            required
            error={errorFor("lifeMonths")}
            hint={
              Number.isInteger(Number(draft.lifeMonths)) && Number(draft.lifeMonths) > 0
                ? lifeText(Number(draft.lifeMonths))
                : undefined
            }
          >
            <Input
              id="asset-life"
              inputMode="numeric"
              value={draft.lifeMonths}
              onChange={(event) => change({ lifeMonths: event.target.value })}
            />
          </Field>
          {draft.method === "reducing_balance" ? (
            <Field id="asset-rate" label="Yearly rate (%)" required error={errorFor("rate")}>
              <Input
                id="asset-rate"
                inputMode="decimal"
                value={draft.rate}
                onChange={(event) => change({ rate: event.target.value })}
              />
            </Field>
          ) : null}
          <Field
            id="asset-salvage"
            label="Salvage value"
            hint="What it should fetch at the end; 0 if nothing"
            error={errorFor("salvage")}
          >
            <MoneyInput
              id="asset-salvage"
              value={draft.salvage}
              onChange={(salvage) => change({ salvage })}
            />
          </Field>
          <div className="md:col-span-2">
            {preview ? (
              <p className="text-sm text-muted-foreground">
                First month <Money value={paisa(preview.firstMonthPaisa)} />; first twelve months{" "}
                <Money value={paisa(preview.firstYearPaisa)} />, leaving a book value of{" "}
                <Money value={paisa(preview.bookAfterYearPaisa)} />.
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">
                Enter the cost and the life to see the monthly charge.
              </p>
            )}
          </div>
        </FormSection>
        <FormSection
          title="Tax book"
          description="For the income tax computation (Third Schedule rates). Not posted to the accounts."
        >
          <SwitchRow
            id="asset-tax"
            label="Keep a tax book"
            description="Depreciates the cost (up to a cap, e.g. for cars) at the Income Tax rate, salvage 0."
            checked={draft.taxBook}
            onCheckedChange={(taxBook) => change({ taxBook })}
            className="md:col-span-2"
          />
          {draft.taxBook ? (
            <>
              <Field id="asset-tax-method" label="Tax method" required>
                <SelectControl
                  id="asset-tax-method"
                  value={draft.taxMethod}
                  onChange={(taxMethod) => change({ taxMethod: taxMethod as DepreciationMethod })}
                  placeholder="Choose"
                  options={DEPRECIATION_METHODS.map((value) => ({
                    value,
                    label: DEPRECIATION_METHOD_LABELS[value],
                  }))}
                />
              </Field>
              <Field id="asset-tax-rate" label="Tax rate (%)" required error={errorFor("taxRate")}>
                <Input
                  id="asset-tax-rate"
                  inputMode="decimal"
                  value={draft.taxRate}
                  onChange={(event) => change({ taxRate: event.target.value })}
                />
              </Field>
              <Field id="asset-tax-cap" label="Cost cap" hint="Optional, e.g. the vehicle cap">
                <MoneyInput
                  id="asset-tax-cap"
                  value={draft.taxCap}
                  onChange={(taxCap) => change({ taxCap })}
                />
              </Field>
            </>
          ) : null}
          <Field id="asset-note" label="Note" hint="Optional" className="md:col-span-2">
            <Textarea
              id="asset-note"
              value={draft.note}
              maxLength={500}
              onChange={(event) => change({ note: event.target.value })}
            />
          </Field>
        </FormSection>
      </FormLayout>
    </>
  );
}

/** FIN-02: one asset — its books, and selling or writing it off. */
export function AssetPage({ id }: { id: string }) {
  const { can } = useSession();
  const asset = useQuery({
    queryKey: financeKeys.one("assets", id),
    queryFn: () => api.get<FixedAssetDto>(`/fixed-assets/${encodeURIComponent(id)}`),
  });
  const [dialog, setDialog] = useState<"dispose" | "edit" | null>(null);
  const crumbs = [{ label: "Fixed assets", href: "/accounting/assets" }];
  if (asset.isPending || asset.isError)
    return (
      <>
        <PageHeader title="Fixed asset" breadcrumbs={crumbs} />
        {asset.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={asset.error} onRetry={() => void asset.refetch()} />
        )}
      </>
    );
  const data = asset.data;
  const style = ASSET_STATUS[data.status];
  const manage = can("asset.manage");
  const facts: { label: string; value: ReactNode }[] = [
    { label: "Code", value: <span className="font-mono">{data.code}</span> },
    { label: "Branch", value: data.branch.code },
    { label: "Cost", value: <Money value={paisa(data.costPaisa)} /> },
    {
      label: "Book value",
      value: <Money value={paisa(data.accounting.bookValuePaisa)} className="font-medium" />,
    },
  ];
  const book = (
    label: string,
    values: { accumulatedPaisa: number; bookValuePaisa: number; lastPeriod: string | null },
    method: string,
  ) => (
    <section className="flex flex-col gap-2 rounded-md border p-3 text-sm" aria-label={label}>
      <h2 className="font-medium">{label}</h2>
      <p className="text-muted-foreground">{method}</p>
      <dl className="grid grid-cols-2 gap-2">
        <div>
          <dt className="text-muted-foreground">Depreciated</dt>
          <dd>
            <Money value={paisa(values.accumulatedPaisa)} />
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Book value</dt>
          <dd className="font-medium">
            <Money value={paisa(values.bookValuePaisa)} />
          </dd>
        </div>
        <div className="col-span-2">
          <dt className="text-muted-foreground">Last run</dt>
          <dd>{values.lastPeriod ? monthLabel(values.lastPeriod) : "Not run yet"}</dd>
        </div>
      </dl>
    </section>
  );
  return (
    <>
      <DocumentPage
        title={data.name}
        breadcrumbs={[...crumbs, { label: data.code }]}
        status={<StatusBadge status={style.status} label={style.label} />}
        facts={facts}
        actions={
          manage
            ? [
                { label: "Change details", icon: Pencil, onSelect: () => setDialog("edit") },
                ...(data.status === "active"
                  ? [
                      {
                        label: "Sell or write off",
                        icon: Ban,
                        destructive: true,
                        onSelect: () => setDialog("dispose"),
                      },
                    ]
                  : []),
              ]
            : []
        }
        tabs={[
          {
            value: "books",
            label: "Books",
            content: (
              <div className="flex flex-col gap-3 text-sm">
                <p className="text-muted-foreground">
                  {data.category} · bought {formatDate(data.acquiredOn)} · salvage{" "}
                  <Money value={paisa(data.salvagePaisa)} /> · account {data.assetAccount.code}{" "}
                  {data.assetAccount.name}
                  {data.serialNo ? ` · serial ${data.serialNo}` : ""}
                </p>
                {data.status !== "active" ? (
                  <p>
                    {style.label} on {formatDate(data.disposedOn ?? data.acquiredOn)}
                    {data.disposalProceedsPaisa ? (
                      <>
                        {" "}
                        for <Money value={paisa(data.disposalProceedsPaisa)} />
                      </>
                    ) : null}
                    .
                  </p>
                ) : null}
                <div className="grid gap-3 md:grid-cols-2">
                  {book("Accounts", data.accounting, methodText(data))}
                  {data.tax && data.taxMethod
                    ? book(
                        "Tax book",
                        data.tax,
                        `${DEPRECIATION_METHOD_LABELS[data.taxMethod]} at ${formatPercent(data.taxRateBp ?? 0)} a year${data.taxCostCapPaisa ? " on cost up to the cap" : ""}`,
                      )
                    : null}
                </div>
                {data.note ? <p>Note: {data.note}</p> : null}
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "fixed_asset", entityId: data.id }}
      />
      <Dialog open={dialog !== null} onOpenChange={(open) => (open ? null : setDialog(null))}>
        <DialogContent>
          {dialog === "dispose" ? (
            <DisposeForm asset={data} onDone={() => setDialog(null)} />
          ) : dialog === "edit" ? (
            <EditForm asset={data} onDone={() => setDialog(null)} />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function EditForm({ asset, onDone }: { asset: FixedAssetDto; onDone: () => void }) {
  const mutation = useFinanceMutation<FixedAssetDto>();
  const [name, setName] = useState(asset.name);
  const [category, setCategory] = useState(asset.category);
  const [serialNo, setSerialNo] = useState(asset.serialNo ?? "");
  const [note, setNote] = useState(asset.note ?? "");
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        mutation.mutate(
          {
            method: "patch",
            path: `/fixed-assets/${asset.id}`,
            body: {
              name: name.trim(),
              category: category.trim(),
              serialNo: serialNo.trim() || null,
              note: note.trim() || null,
              ifUnmodifiedSince: asset.updatedAt,
            },
          },
          {
            onSuccess: () => {
              toast.success("Asset updated");
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Change {asset.code}</DialogTitle>
        <DialogDescription>Amounts, dates and methods stay as recorded.</DialogDescription>
      </DialogHeader>
      <Field id="edit-name" label="Name" required>
        <Input id="edit-name" value={name} onChange={(event) => setName(event.target.value)} />
      </Field>
      <Field id="edit-category" label="Category" required>
        <Input
          id="edit-category"
          value={category}
          onChange={(event) => setCategory(event.target.value)}
        />
      </Field>
      <Field id="edit-serial" label="Serial number">
        <Input
          id="edit-serial"
          value={serialNo}
          onChange={(event) => setSerialNo(event.target.value)}
        />
      </Field>
      <Field id="edit-note" label="Note">
        <Textarea id="edit-note" value={note} onChange={(event) => setNote(event.target.value)} />
      </Field>
      <FormError message={mutation.isError ? detailedError(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}

function DisposeForm({ asset, onDone }: { asset: FixedAssetDto; onDone: () => void }) {
  const mutation = useFinanceMutation<FixedAssetDto>();
  const [status, setStatus] = useState<"disposed" | "written_off">("disposed");
  const [disposedOn, setDisposedOn] = useState(businessDateOf(new Date()));
  const [proceeds, setProceeds] = useState<Paisa | null>(null);
  const [cashAccountId, setCashAccountId] = useState("");
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (reason.trim() === "") return setProblem("Say why");
        const amount = status === "disposed" ? (proceeds ?? 0) : 0;
        if (amount > 0 && !cashAccountId) return setProblem("Choose where the money went");
        setProblem(null);
        mutation.mutate(
          {
            method: "post",
            path: `/fixed-assets/${asset.id}/dispose`,
            body: {
              status,
              disposedOn,
              proceedsPaisa: amount,
              cashAccountId: amount > 0 ? cashAccountId : null,
              reason: reason.trim(),
            },
          },
          {
            onSuccess: () => {
              toast.success(status === "disposed" ? "Asset sold" : "Asset written off");
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Sell or write off {asset.code}</DialogTitle>
        <DialogDescription>
          The book value <Money value={paisa(asset.accounting.bookValuePaisa)} /> leaves the
          accounts; any difference from the money received is a gain or loss. Run this month&apos;s
          depreciation first if it matters.
        </DialogDescription>
      </DialogHeader>
      <Field id="dispose-kind" label="What happened" required>
        <SelectControl
          id="dispose-kind"
          value={status}
          onChange={(value) => setStatus(value as "disposed" | "written_off")}
          placeholder="Choose"
          options={[
            { value: "disposed", label: "Sold" },
            { value: "written_off", label: "Written off (broken, lost, scrapped)" },
          ]}
        />
      </Field>
      <Field id="dispose-date" label="On" required>
        <Input
          id="dispose-date"
          type="date"
          value={disposedOn}
          min={asset.acquiredOn}
          max={businessDateOf(new Date())}
          onChange={(event) => setDisposedOn(event.target.value)}
        />
      </Field>
      {status === "disposed" ? (
        <>
          <Field id="dispose-proceeds" label="Money received">
            <MoneyInput id="dispose-proceeds" value={proceeds} onChange={setProceeds} />
          </Field>
          {proceeds && proceeds > 0 ? (
            <Field id="dispose-cash" label="Received into" required>
              <MoneyAccountSelect
                id="dispose-cash"
                branchId={asset.branch.id}
                value={cashAccountId}
                onChange={setCashAccountId}
              />
            </Field>
          ) : null}
        </>
      ) : null}
      <Field id="dispose-reason" label="Reason" required>
        <Textarea
          id="dispose-reason"
          value={reason}
          maxLength={500}
          onChange={(event) => setReason(event.target.value)}
        />
      </Field>
      <FormError message={problem ?? (mutation.isError ? detailedError(mutation.error) : null)} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button
          type="submit"
          variant="destructive"
          disabled={mutation.isPending}
          aria-busy={mutation.isPending}
        >
          {status === "disposed" ? "Record sale" : "Write off"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** FIN-02/14: monthly depreciation runs, per book. */
export function DepreciationRuns() {
  const { can } = useSession();
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const screen = useListScreen<DepreciationRunDto>({
    screen: "accounting.depreciation",
    path: "/depreciation-runs",
    queryKey: (query) => financeKeys.list("depreciation", query),
    sort: "-period",
    filters: { book: "" },
  });
  const { state, update } = screen;
  const columns: ColumnDef<DepreciationRunDto>[] = [
    {
      id: "period",
      header: "Month",
      cell: ({ row }) => (
        <Link href={runRoute(row.original.id)} className="font-medium hover:underline">
          {monthLabel(row.original.period)}
        </Link>
      ),
      meta: { label: "Month", sortField: "period", csv: (entry) => entry.period },
    },
    {
      id: "book",
      header: "Book",
      cell: ({ row }) => DEPRECIATION_BOOK_LABELS[row.original.book],
      meta: { label: "Book", csv: (entry) => DEPRECIATION_BOOK_LABELS[entry.book] },
    },
    {
      id: "assets",
      header: "Assets",
      cell: ({ row }) => row.original.lines.length,
      meta: { label: "Assets", align: "right", csv: (entry) => entry.lines.length },
    },
    {
      id: "total",
      header: "Depreciation",
      cell: ({ row }) => <Money value={paisa(row.original.totalPaisa)} />,
      meta: { label: "Depreciation", align: "right", csv: (entry) => entry.totalPaisa / 100 },
    },
  ];
  return (
    <>
      <PageHeader
        title="Depreciation runs"
        description="Each month's depreciation, per book. A run books what is due through its month, catching up any month skipped."
        primaryAction={
          can("asset.manage") ? (
            <Button onClick={() => setRunning(true)}>
              <CalendarCheck aria-hidden />
              Run depreciation
            </Button>
          ) : undefined
        }
      />
      <AssetsNav />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(entry) => entry.id}
        onOpen={(entry) => router.push(runRoute(entry.id))}
        caption="Depreciation runs"
        exportName="depreciation-runs"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "book",
                label: "Book",
                value: state.filters.book || "any",
                options: [
                  { value: "any", label: "Both books" },
                  ...DEPRECIATION_BOOKS.map((value) => ({
                    value,
                    label: DEPRECIATION_BOOK_LABELS[value],
                  })),
                ],
                onChange: (value) => update({ book: value === "any" ? "" : value }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(entry) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{monthLabel(entry.period)}</span>
              <Money value={paisa(entry.totalPaisa)} className="font-medium" />
            </div>
            <span className="text-sm text-muted-foreground">
              {DEPRECIATION_BOOK_LABELS[entry.book]} · {entry.lines.length} asset
              {entry.lines.length === 1 ? "" : "s"}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Landmark}
            title="No depreciation runs yet"
            description="Run depreciation at the end of each month; the accounts run posts to the journal."
          />
        }
      />
      <Dialog open={running} onOpenChange={setRunning}>
        <DialogContent>
          {running ? (
            <RunForm
              onDone={(run) => {
                setRunning(false);
                if (run) router.push(runRoute(run.id));
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function RunForm({ onDone }: { onDone: (run: DepreciationRunDto | null) => void }) {
  const mutation = useFinanceMutation<DepreciationRunDto>();
  const [id, setId] = useState(uuidv7);
  const thisMonth = monthOf(businessDateOf(new Date()));
  const [book, setBook] = useState<DepreciationBook>("accounting");
  const [period, setPeriod] = useState(previousMonth(thisMonth));
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        mutation.mutate(
          { method: "post", path: "/depreciation-runs", body: { id, book, period } },
          {
            onSuccess: (run) => {
              toast.success(`Depreciation for ${monthLabel(run.period)} booked`);
              onDone(run);
            },
            onError: () => setId(uuidv7()),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Run depreciation</DialogTitle>
        <DialogDescription>
          For every asset in use across all branches. Months run in order; this month can be run
          once it has started, and a later run picks up what is left.
        </DialogDescription>
      </DialogHeader>
      <Field id="run-book" label="Book" required>
        <SelectControl
          id="run-book"
          value={book}
          onChange={(value) => setBook(value as DepreciationBook)}
          placeholder="Choose"
          options={DEPRECIATION_BOOKS.map((value) => ({
            value,
            label: DEPRECIATION_BOOK_LABELS[value],
          }))}
        />
      </Field>
      <Field id="run-period" label="Through the month of" required>
        <Input
          id="run-period"
          type="month"
          value={period}
          max={thisMonth}
          onChange={(event) => setPeriod(event.target.value || previousMonth(thisMonth))}
        />
      </Field>
      <FormError message={mutation.isError ? detailedError(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={() => onDone(null)}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          Run
        </Button>
      </DialogFooter>
    </form>
  );
}

export function DepreciationRunPage({ id }: { id: string }) {
  const run = useQuery({
    queryKey: financeKeys.one("depreciation", id),
    queryFn: () => api.get<DepreciationRunDto>(`/depreciation-runs/${encodeURIComponent(id)}`),
  });
  const crumbs = [{ label: "Depreciation runs", href: "/accounting/assets/depreciation" }];
  if (run.isPending || run.isError)
    return (
      <>
        <PageHeader title="Depreciation run" breadcrumbs={crumbs} />
        {run.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={run.error} onRetry={() => void run.refetch()} />
        )}
      </>
    );
  const data = run.data;
  return (
    <DocumentPage
      title={`${monthLabel(data.period)} · ${DEPRECIATION_BOOK_LABELS[data.book]}`}
      breadcrumbs={[...crumbs, { label: monthLabel(data.period) }]}
      facts={[
        { label: "Depreciation", value: <Money value={paisa(data.totalPaisa)} /> },
        { label: "Run", value: `${formatDateTime(data.createdAt)} by ${data.createdBy.name}` },
      ]}
      tabs={[
        {
          value: "lines",
          label: `Assets (${data.lines.length})`,
          content: (
            <div className="flex flex-col gap-3 text-sm">
              {data.book === "tax" ? (
                <p className="text-muted-foreground">
                  The tax book is not posted; it feeds the income tax computation.
                </p>
              ) : null}
              {data.lines.length === 0 ? (
                <p className="text-muted-foreground">Nothing was due this month.</p>
              ) : (
                <ul className="flex flex-col divide-y rounded-md border" aria-label="Assets">
                  {data.lines.map((line) => (
                    <li
                      key={line.asset.id}
                      className="flex flex-wrap items-center gap-x-4 gap-y-1 p-3"
                    >
                      <span className="flex min-w-0 flex-1 basis-48 flex-col">
                        <Link href={route(line.asset.id)} className="font-medium hover:underline">
                          {line.asset.name}
                        </Link>
                        <span className="text-xs text-muted-foreground">
                          <span className="font-mono">{line.asset.code}</span> · {line.branch.code}
                        </span>
                      </span>
                      <span className="flex flex-col items-end">
                        <Money value={paisa(line.amountPaisa)} className="font-medium" />
                        <span className="text-xs text-muted-foreground">
                          book <Money value={paisa(line.bookValuePaisa)} />
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ),
        },
      ]}
      timeline={{ entityType: "depreciation_run", entityId: data.id }}
    />
  );
}

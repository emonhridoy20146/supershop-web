"use client";

import {
  formatQty,
  milliQty,
  paisa,
  uuidv7,
  type B2bPriceListDto,
  type CatalogSearchResultDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { Pencil, Plus, Tags, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { EntityPicker, CREATE_PRODUCT } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { QtyInput } from "@/components/qty-input";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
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
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { searchResultName } from "@/features/inventory/line-items";
import { errorMessage } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { searchCatalog } from "@/features/suppliers/api";
import { formatDate } from "@/lib/format";
import { b2bKeys, useB2bMutation, usePriceList } from "./api";
import { B2B_ROOT } from "./nav";
import {
  addBreak,
  addProduct,
  againstShelf,
  emptyPriceList,
  priceListBody,
  priceListForm,
  priceListProblems,
  removeRow,
  type PriceListForm,
  type PriceRow,
} from "./price-list-model";

const LIST = `${B2B_ROOT}/price-lists`;
const YES = "true";
const NO = "false";

/** "1 Jan 2027 – 31 Mar 2027", "From 1 Jan 2027", "Always". */
export function validityText(list: Pick<B2bPriceListDto, "validFrom" | "validTo">): string {
  if (list.validFrom && list.validTo)
    return `${formatDate(list.validFrom)} – ${formatDate(list.validTo)}`;
  if (list.validFrom) return `From ${formatDate(list.validFrom)}`;
  if (list.validTo) return `Until ${formatDate(list.validTo)}`;
  return "Always";
}

const productCount = (list: B2bPriceListDto) =>
  new Set(list.items.map((item) => item.variantId)).size;

function ActiveBadge({ active }: { active: boolean }) {
  return <Badge tone={active ? "success" : "neutral"}>{active ? "Active" : "Off"}</Badge>;
}

const columns: ColumnDef<B2bPriceListDto>[] = [
  {
    id: "name",
    header: "Price list",
    cell: ({ row }) => <span className="font-medium">{row.original.name}</span>,
    meta: { label: "Price list", sortField: "name", csv: (list) => list.name },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <ActiveBadge active={row.original.isActive} />,
    meta: { label: "Status", csv: (list) => (list.isActive ? "active" : "off") },
  },
  {
    id: "valid",
    header: "Valid",
    cell: ({ row }) => validityText(row.original),
    meta: { label: "Valid", lowPriority: true, csv: (list) => validityText(list) },
  },
  {
    id: "products",
    header: "Products",
    cell: ({ row }) => productCount(row.original),
    meta: { label: "Products", align: "right", csv: (list) => String(productCount(list)) },
  },
  {
    id: "companies",
    header: "Companies",
    cell: ({ row }) => row.original.customerCount,
    meta: { label: "Companies", align: "right", csv: (list) => String(list.customerCount) },
  },
];

/** B2B-02: the price lists companies buy at, with quantity breaks. */
export function PriceListsList() {
  const router = useRouter();
  const { can } = useSession();
  const screen = useListScreen<B2bPriceListDto>({
    screen: "b2b.price-lists",
    path: "/b2b/price-lists",
    queryKey: (query) => [...b2bKeys.priceLists, "list", query],
    sort: "name",
    filters: { active: YES },
  });
  const { state, update } = screen;
  const add = can("business_price_list.manage") ? (
    <Button asChild>
      <Link href={`${LIST}/new`}>
        <Plus aria-hidden />
        New price list
      </Link>
    </Button>
  ) : undefined;
  return (
    <>
      <PageHeader
        title="Price lists"
        description="Wholesale prices for the companies on each list, VAT included, with lower prices from larger quantities. A product not on the list sells at the shelf price."
        primaryAction={add}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(list) => list.id}
        onOpen={(list) => router.push(`${LIST}/${list.id}`)}
        caption="Price lists"
        exportName="price-lists"
        toolbar={
          <FilterBar
            search={{ value: state.q, onChange: (q) => update({ q }), placeholder: "Search name" }}
            filters={[
              {
                key: "active",
                label: "Status",
                value: state.filters.active ?? "",
                options: [
                  { value: "", label: "Any status" },
                  { value: YES, label: "Active" },
                  { value: NO, label: "Off" },
                ],
                onChange: (active) => update({ active }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(list) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{list.name}</span>
              <ActiveBadge active={list.isActive} />
            </div>
            <span className="text-sm text-muted-foreground">
              {validityText(list)} · {productCount(list)} products · {list.customerCount} companies
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Tags}
            title={screen.filtered ? "No price lists match" : "No price lists yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Make a list of wholesale prices, then give it to companies on their page."
            }
            action={screen.filtered ? undefined : add}
          />
        }
      />
    </>
  );
}

const SHELF_LABELS = { below: "Below shelf", same: "Shelf price", above: "Above shelf" } as const;
const SHELF_TONES = { below: "success", same: "neutral", above: "warning" } as const;

function ShelfBadge({
  pricePaisa,
  shelfPricePaisa,
}: {
  pricePaisa: number;
  shelfPricePaisa: number;
}) {
  const where = againstShelf({ pricePaisa, shelfPricePaisa });
  return <Badge tone={SHELF_TONES[where]}>{SHELF_LABELS[where]}</Badge>;
}

/** "From the first unit" or "From 10 kg". */
function fromText(minQtyMilli: number, unitCode: string | undefined): string {
  if (minQtyMilli === 0) return "From the first unit";
  return `From ${formatQty(milliQty(minQtyMilli))}${unitCode ? ` ${unitCode}` : ""}`;
}

export function PriceListPage({ id }: { id: string }) {
  const query = usePriceList(id);
  if (!query.data)
    return (
      <>
        <PageHeader title="Price list" breadcrumbs={[{ label: "Price lists", href: LIST }]} />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  return <PriceListDocument list={query.data} />;
}

function PriceListDocument({ list }: { list: B2bPriceListDto }) {
  const { can } = useSession();
  const manage = can("business_price_list.manage");
  const mutation = useB2bMutation<B2bPriceListDto>();
  return (
    <DocumentPage
      title={list.name}
      breadcrumbs={[{ label: "Price lists", href: LIST }, { label: list.name }]}
      status={<ActiveBadge active={list.isActive} />}
      facts={[
        { label: "Valid", value: validityText(list) },
        { label: "Products", value: String(productCount(list)) },
        { label: "Companies", value: String(list.customerCount) },
      ]}
      primaryAction={
        manage ? (
          <Button asChild>
            <Link href={`${LIST}/${list.id}/edit`}>
              <Pencil aria-hidden />
              Edit prices
            </Link>
          </Button>
        ) : undefined
      }
      actions={
        manage
          ? [
              {
                label: list.isActive ? "Turn off" : "Turn on",
                destructive: list.isActive,
                onSelect: () =>
                  mutation.mutate(
                    {
                      method: "patch",
                      path: `/b2b/price-lists/${list.id}`,
                      body: { isActive: !list.isActive },
                    },
                    {
                      onSuccess: () =>
                        toast.success(
                          list.isActive
                            ? `${list.name} is off: its companies pay shelf prices`
                            : `${list.name} is on`,
                        ),
                      onError: (error) => toast.error(errorMessage(error)),
                    },
                  ),
              },
            ]
          : []
      }
      tabs={[
        {
          value: "prices",
          label: `Prices (${list.items.length})`,
          content:
            list.items.length === 0 ? (
              <EmptyState
                icon={Tags}
                title="No prices on this list"
                description="Its companies pay shelf prices until prices are added."
              />
            ) : (
              <Table aria-label="Prices">
                <TableHeader>
                  <TableRow>
                    <TableHead>Product</TableHead>
                    <TableHead>Quantity</TableHead>
                    <TableHead className="text-right">Price</TableHead>
                    <TableHead className="text-right">Shelf</TableHead>
                    <TableHead>Against shelf</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {list.items.map((item) => (
                    <TableRow key={`${item.variantId}@${item.minQtyMilli}`}>
                      <TableCell>
                        <span className="flex flex-col">
                          <span>{item.name}</span>
                          <span className="font-mono text-xs text-muted-foreground">
                            {item.sku}
                          </span>
                        </span>
                      </TableCell>
                      <TableCell>{fromText(item.minQtyMilli, item.unitCode)}</TableCell>
                      <TableCell className="text-right">
                        <Money value={paisa(item.pricePaisa)} />
                      </TableCell>
                      <TableCell className="text-right">
                        <Money value={paisa(item.shelfPricePaisa)} />
                      </TableCell>
                      <TableCell>
                        <ShelfBadge
                          pricePaisa={item.pricePaisa}
                          shelfPricePaisa={item.shelfPricePaisa}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ),
        },
        ...(list.notes
          ? [
              {
                value: "notes",
                label: "Notes",
                content: <p className="text-sm whitespace-pre-line">{list.notes}</p>,
              },
            ]
          : []),
      ]}
      timeline={{ entityType: "business_price_list", entityId: list.id }}
    />
  );
}

function PriceListFormView({ list }: { list?: B2bPriceListDto }) {
  const router = useRouter();
  const mutation = useB2bMutation<B2bPriceListDto>();
  const [id] = useState(uuidv7);
  const [form, setForm] = useState<PriceListForm>(() =>
    list ? priceListForm(list) : emptyPriceList,
  );
  const [tried, setTried] = useState(false);
  const [touched, setTouched] = useState(false);
  const [saved, setSaved] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const problems = priceListProblems(form);
  const shown = (key: string) => (tried ? problems[key] : undefined);
  const set = (patch: Partial<PriceListForm>) => {
    setTouched(true);
    setForm((current) => ({ ...current, ...patch }));
  };
  const setRow = (key: string, patch: Partial<PriceRow>) =>
    set({ rows: form.rows.map((row) => (row.key === key ? { ...row, ...patch } : row)) });

  const submit = () => {
    setTried(true);
    if (Object.keys(problems).length > 0) {
      setFormError("Check the fields marked in red.");
      return;
    }
    setFormError(null);
    const body = priceListBody(form);
    mutation.mutate(
      list
        ? { method: "patch", path: `/b2b/price-lists/${list.id}`, body }
        : { method: "post", path: "/b2b/price-lists", body: { id, ...body } },
      {
        onSuccess: (result) => {
          setSaved(true);
          toast.success(list ? "Prices saved" : `${result.name} made`);
          router.push(`${LIST}/${result.id}`);
        },
        onError: (error) => setFormError(errorMessage(error)),
      },
    );
  };

  return (
    <FormLayout
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      dirty={touched && !saved}
      pending={mutation.isPending}
      submitLabel={list ? "Save prices" : "Make price list"}
      onCancel={() => router.push(list ? `${LIST}/${list.id}` : LIST)}
      error={<FormError message={formError} />}
    >
      <FormSection
        title="List"
        description="Outside its dates the list is ignored and shelf prices apply."
      >
        <Field id="price-list-name" label="Name" required error={shown("name")}>
          <Input
            id="price-list-name"
            value={form.name}
            onChange={(event) => set({ name: event.target.value })}
            aria-invalid={shown("name") ? true : undefined}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field id="price-list-from" label="Valid from">
            <Input
              id="price-list-from"
              type="date"
              value={form.validFrom}
              onChange={(event) => set({ validFrom: event.target.value })}
            />
          </Field>
          <Field id="price-list-to" label="Valid to" error={shown("validTo")}>
            <Input
              id="price-list-to"
              type="date"
              value={form.validTo}
              onChange={(event) => set({ validTo: event.target.value })}
              aria-invalid={shown("validTo") ? true : undefined}
            />
          </Field>
        </div>
        <Field id="price-list-notes" label="Notes" className="md:col-span-2">
          <Textarea
            id="price-list-notes"
            rows={2}
            value={form.notes}
            onChange={(event) => set({ notes: event.target.value })}
          />
        </Field>
      </FormSection>
      <FormSection
        title="Prices"
        description="VAT included. A quantity break gives a lower price from that quantity up."
      >
        <div className="flex flex-col gap-3 md:col-span-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="price-list-add" className="text-sm font-medium">
              Add a product
            </label>
            <EntityPicker<CatalogSearchResultDto>
              create={CREATE_PRODUCT}
              id="price-list-add"
              value={null}
              onChange={(item) => (item ? set({ rows: addProduct(form.rows, item) }) : null)}
              search={async (q) => (await searchCatalog(q)).filter((item) => item.sellable)}
              getKey={(item) => item.variantId}
              renderOption={(item) => (
                <span className="flex min-w-0 items-center justify-between gap-2">
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate">{searchResultName(item)}</span>
                    <span className="font-mono text-xs text-muted-foreground">{item.sku}</span>
                  </span>
                  <Money value={paisa(item.pricePaisa)} />
                </span>
              )}
              renderValue={(item) => searchResultName(item)}
              placeholder="Search for a product"
              queryKey={["catalog", "search"]}
            />
          </div>
          {form.rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No prices yet: add a product.</p>
          ) : (
            <ul className="flex flex-col divide-y rounded-lg border" aria-label="Prices">
              {form.rows.map((row) => (
                <PriceRowView
                  key={row.key}
                  row={row}
                  problem={shown(`row.${row.key}`)}
                  onChange={(patch) => setRow(row.key, patch)}
                  onBreak={() => set({ rows: addBreak(form.rows, row.variantId) })}
                  onRemove={() => set({ rows: removeRow(form.rows, row.key) })}
                />
              ))}
            </ul>
          )}
        </div>
      </FormSection>
    </FormLayout>
  );
}

function PriceRowView({
  row,
  problem,
  onChange,
  onBreak,
  onRemove,
}: {
  row: PriceRow;
  problem: string | undefined;
  onChange: (patch: Partial<PriceRow>) => void;
  onBreak: () => void;
  onRemove: () => void;
}) {
  const base = row.minQtyMilli === 0;
  const label = base ? row.name : `${row.name}, quantity break`;
  return (
    <li className="flex flex-col gap-2 p-3" aria-label={label}>
      <div className="flex flex-wrap items-end gap-3">
        <span className="flex min-w-40 flex-1 flex-col">
          {base ? (
            <>
              <span className="font-medium">{row.name}</span>
              <span className="text-xs text-muted-foreground">
                <span className="font-mono">{row.sku}</span> · shelf{" "}
                <Money value={paisa(row.shelfPricePaisa)} />
              </span>
            </>
          ) : (
            <span className="pl-4 text-sm text-muted-foreground">Quantity break</span>
          )}
        </span>
        <div className="flex w-36 flex-col gap-1">
          {base ? (
            <span className="text-sm text-muted-foreground">From the first unit</span>
          ) : (
            <QtyInput
              aria-label={`From quantity, ${row.name}`}
              value={row.minQtyMilli === null ? null : milliQty(row.minQtyMilli)}
              onChange={(value) => onChange({ minQtyMilli: value })}
              unit={row.unitCode}
              allowsFraction={row.allowsFraction}
            />
          )}
        </div>
        <div className="w-36">
          <MoneyInput
            aria-label={base ? `Price of ${row.name}` : `Break price of ${row.name}`}
            value={row.price}
            onChange={(price) => onChange({ price })}
            aria-invalid={problem ? true : undefined}
          />
        </div>
        <div className="flex gap-1">
          {base ? (
            <Button type="button" variant="outline" size="sm" onClick={onBreak}>
              <Plus aria-hidden />
              Add a break
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={base ? `Remove ${row.name}` : `Remove this break of ${row.name}`}
            onClick={onRemove}
          >
            <Trash2 aria-hidden />
          </Button>
        </div>
      </div>
      {problem ? <p className="text-xs font-medium text-destructive-strong">{problem}</p> : null}
    </li>
  );
}

export function PriceListNew() {
  return (
    <>
      <PageHeader
        title="New price list"
        breadcrumbs={[{ label: "Price lists", href: LIST }, { label: "New" }]}
      />
      <PriceListFormView />
    </>
  );
}

export function PriceListEdit({ id }: { id: string }) {
  const query = usePriceList(id);
  const crumbs = [{ label: "Price lists", href: LIST }];
  if (!query.data)
    return (
      <>
        <PageHeader title="Edit prices" breadcrumbs={crumbs} />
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
        title={`Edit ${query.data.name}`}
        breadcrumbs={[
          ...crumbs,
          { label: query.data.name, href: `${LIST}/${id}` },
          { label: "Edit" },
        ]}
      />
      <PriceListFormView list={query.data} />
    </>
  );
}

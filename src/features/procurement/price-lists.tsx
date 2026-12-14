"use client";

import {
  paisa,
  uuidv7,
  type CatalogSearchResultDto,
  type FileDto,
  type Paisa,
  type SupplierCostDto,
  type SupplierListItemDto,
  type SupplierPriceListDto,
  type SupplierRefDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Check, Download, FileText, Pencil, Plus, Send, Tags, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { EntityPicker, CREATE_PRODUCT, CREATE_SUPPLIER } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { ImageUploadButton } from "@/components/image-upload";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { searchResultName } from "@/features/inventory/line-items";
import { itemName } from "@/features/inventory/item-name";
import { errorMessage } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { searchCatalog } from "@/features/suppliers/api";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { procurementKeys, searchSuppliers, useProcurementMutation } from "./api";
import { changeText, PRICE_LIST_STATUS } from "./model";
import { approvalByMaker, SelfApprovalNote } from "@/features/workflow/self-approval";

const route = (id: string) => `/purchasing/price-lists/${id}`;

type CostRow = { variantId: string; sku: string; name: string; cost: Paisa | null };

/** The lines as the API takes them, or the first problem. */
export function priceListLines(
  rows: readonly CostRow[],
): { lines: { variantId: string; costPaisa: number }[] } | { error: string } {
  if (rows.length === 0) return { error: "Add at least one product" };
  const missing = rows.find((row) => row.cost === null);
  if (missing) return { error: `Enter the cost of ${missing.sku}` };
  return { lines: rows.map((row) => ({ variantId: row.variantId, costPaisa: row.cost ?? 0 })) };
}

/** SRM-11: a supplier's new costs from a date, drafted or changed. */
export function PriceListForm({ list }: { list: SupplierPriceListDto | null }) {
  const router = useRouter();
  const mutation = useProcurementMutation<SupplierPriceListDto>();
  const [id] = useState(() => list?.id ?? uuidv7());
  const [supplier, setSupplier] = useState<SupplierRefDto | null>(list?.supplier ?? null);
  const [effectiveFrom, setEffectiveFrom] = useState(list?.effectiveFrom ?? "");
  const [note, setNote] = useState(list?.note ?? "");
  const [file, setFile] = useState<{ id: string; url: string | null } | null>(
    list?.file ? { id: list.file.id, url: null } : null,
  );
  const [rows, setRows] = useState<CostRow[]>(() =>
    (list?.lines ?? []).map((line) => ({
      variantId: line.variant.id,
      sku: line.variant.sku,
      name: itemName(line.variant),
      cost: paisa(line.costPaisa),
    })),
  );
  const [problem, setProblem] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saved, setSaved] = useState(false);
  const loadCurrent = async () => {
    if (!supplier) return setProblem("Choose the supplier first");
    setLoading(true);
    try {
      const current = await api.get<SupplierCostDto[]>("/supplier-price-lists/current", {
        query: { supplierId: supplier.id },
      });
      setRows((existing) => {
        const known = new Set(existing.map((row) => row.variantId));
        return [
          ...existing,
          ...current
            .filter((entry) => !known.has(entry.variant.id))
            .map((entry) => ({
              variantId: entry.variant.id,
              sku: entry.variant.sku,
              name: itemName(entry.variant),
              cost: paisa(entry.costPaisa),
            })),
        ];
      });
      toast.success(
        current.length === 0
          ? `${supplier.name} has no costs on record yet`
          : `${current.length} current cost${current.length === 1 ? "" : "s"} loaded — change the ones that moved`,
      );
    } catch (failure) {
      setProblem(errorMessage(failure));
    } finally {
      setLoading(false);
    }
  };
  return (
    <>
      <PageHeader
        title={list ? "Change the price list" : "New supplier price list"}
        breadcrumbs={[
          { label: "Price lists", href: "/purchasing/price-lists" },
          { label: list ? "Change" : "New" },
        ]}
        description="Costs apply from their date once someone else approves them; receipts still record what was actually paid."
      />
      <FormLayout
        onSubmit={(event) => {
          event.preventDefault();
          if (!supplier) return setProblem("Choose the supplier");
          if (!effectiveFrom) return setProblem("Choose the date the costs start");
          const lines = priceListLines(rows);
          if ("error" in lines) return setProblem(lines.error);
          setProblem(null);
          const body = {
            effectiveFrom,
            note: note.trim() || null,
            fileId: file?.id ?? null,
            lines: lines.lines,
          };
          mutation.mutate(
            list
              ? { method: "patch", path: `/supplier-price-lists/${list.id}`, body }
              : {
                  method: "post",
                  path: "/supplier-price-lists",
                  body: { id, supplierId: supplier.id, ...body },
                },
            {
              onSuccess: () => {
                setSaved(true);
                toast.success(list ? "Price list changed" : "Price list saved as a draft");
                router.push(route(id));
              },
            },
          );
        }}
        dirty={!saved && (rows.length > 0 || supplier !== null)}
        pending={mutation.isPending}
        submitLabel={list ? "Save" : "Save draft"}
        onCancel={() => router.push(list ? route(list.id) : "/purchasing/price-lists")}
        error={
          <FormError message={problem ?? (mutation.error ? errorMessage(mutation.error) : null)} />
        }
      >
        <FormSection title="Supplier and date">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="price-list-supplier" className="text-sm font-medium">
              Supplier
            </label>
            <EntityPicker<SupplierListItemDto | SupplierRefDto>
              create={CREATE_SUPPLIER}
              id="price-list-supplier"
              value={supplier}
              onChange={(value) =>
                setSupplier(value ? { id: value.id, code: value.code, name: value.name } : null)
              }
              search={searchSuppliers}
              getKey={(value) => value.id}
              renderOption={(value) => `${value.code} · ${value.name}`}
              renderValue={(value) => value.name}
              placeholder="Search suppliers"
              queryKey={["suppliers", "search", "active"]}
              disabled={list !== null}
            />
          </div>
          <Field id="price-list-from" label="Costs from" required>
            <Input
              id="price-list-from"
              type="date"
              value={effectiveFrom}
              onChange={(event) => setEffectiveFrom(event.target.value)}
              className="w-44"
            />
          </Field>
          <Field id="price-list-note" label="Note" className="md:col-span-2">
            <Textarea
              id="price-list-note"
              value={note}
              maxLength={1000}
              rows={2}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
          <div className="flex flex-col gap-2 md:col-span-2">
            <span className="text-sm font-medium">Supplier&apos;s sheet</span>
            <div className="flex flex-wrap items-center gap-3">
              {file ? (
                <span className="inline-flex items-center gap-2 text-sm">
                  <FileText className="size-4" aria-hidden />
                  Attached
                </span>
              ) : null}
              <ImageUploadButton
                purpose="document_attachment"
                onUploaded={(uploaded: FileDto) => setFile({ id: uploaded.id, url: uploaded.url })}
              >
                {file ? "Replace the sheet" : "Attach the price sheet"}
              </ImageUploadButton>
              {file ? (
                <Button type="button" variant="ghost" onClick={() => setFile(null)}>
                  <Trash2 aria-hidden />
                  Remove
                </Button>
              ) : null}
            </div>
            <p className="text-xs text-muted-foreground">
              Photo or PDF of the supplier&apos;s list, kept with it.
            </p>
          </div>
        </FormSection>
        <section className="flex flex-col gap-3" aria-labelledby="price-list-lines">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="price-list-lines" className="text-base font-semibold">
              Costs ({rows.length})
            </h2>
            <Button
              type="button"
              variant="outline"
              onClick={() => void loadCurrent()}
              disabled={loading}
              aria-busy={loading}
            >
              <Download aria-hidden />
              Load current costs
            </Button>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="price-list-add" className="text-sm font-medium">
              Add a product
            </label>
            <EntityPicker<CatalogSearchResultDto>
              create={CREATE_PRODUCT}
              id="price-list-add"
              value={null}
              onChange={(item) => {
                if (!item || rows.some((row) => row.variantId === item.variantId)) return;
                setRows((current) => [
                  ...current,
                  {
                    variantId: item.variantId,
                    sku: item.sku,
                    name: searchResultName(item),
                    cost: null,
                  },
                ]);
              }}
              search={searchCatalog}
              onScan={async (code) => (await searchCatalog(code))[0] ?? null}
              getKey={(item) => item.variantId}
              renderOption={(item) => (
                <span className="flex flex-col">
                  <span>{searchResultName(item)}</span>
                  <span className="font-mono text-xs text-muted-foreground">{item.sku}</span>
                </span>
              )}
              renderValue={(item) => searchResultName(item)}
              placeholder="Search or scan a product"
              queryKey={["catalog", "search"]}
            />
          </div>
          {rows.length > 0 ? (
            <ul className="flex flex-col divide-y rounded-md border" aria-label="Costs">
              {rows.map((row) => (
                <li key={row.variantId} className="flex flex-wrap items-center gap-2 p-2">
                  <span className="flex min-w-0 flex-1 basis-40 flex-col">
                    <span className="truncate text-sm font-medium">{row.name}</span>
                    <span className="font-mono text-xs text-muted-foreground">{row.sku}</span>
                  </span>
                  <div className="w-36">
                    <MoneyInput
                      aria-label={`Cost of ${row.sku}`}
                      value={row.cost}
                      onChange={(cost) =>
                        setRows((current) =>
                          current.map((entry) =>
                            entry.variantId === row.variantId ? { ...entry, cost } : entry,
                          ),
                        )
                      }
                    />
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${row.sku}`}
                    onClick={() =>
                      setRows((current) =>
                        current.filter((entry) => entry.variantId !== row.variantId),
                      )
                    }
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      </FormLayout>
    </>
  );
}

/** SRM-11: suppliers' price lists, waiting or in force. */
export function PriceListsList() {
  const { can } = useSession();
  const router = useRouter();
  const screen = useListScreen<SupplierPriceListDto>({
    screen: "purchasing.price-lists",
    path: "/supplier-price-lists",
    queryKey: (query) => procurementKeys.list("price-lists", query),
    sort: "-createdAt",
    filters: { status: "" },
  });
  const { state, update } = screen;
  const columns: ColumnDef<SupplierPriceListDto>[] = [
    {
      id: "supplier",
      header: "Supplier",
      cell: ({ row }) => (
        <Link href={route(row.original.id)} className="font-medium hover:underline">
          {row.original.supplier.name}
        </Link>
      ),
      meta: { label: "Supplier", csv: (entry) => entry.supplier.name },
    },
    {
      id: "effectiveFrom",
      header: "From",
      cell: ({ row }) => formatDate(row.original.effectiveFrom),
      meta: { label: "From", sortField: "effectiveFrom", csv: (entry) => entry.effectiveFrom },
    },
    {
      id: "lines",
      header: "Products",
      cell: ({ row }) => row.original.lines.length,
      meta: { label: "Products", align: "right", csv: (entry) => entry.lines.length },
    },
    {
      id: "changes",
      header: "Changes",
      cell: ({ row }) => (
        <span className="flex flex-wrap gap-1">
          {row.original.increases > 0 ? (
            <Badge tone="warning">{row.original.increases} up</Badge>
          ) : null}
          {row.original.decreases > 0 ? (
            <Badge tone="success">{row.original.decreases} down</Badge>
          ) : null}
          {row.original.increases === 0 && row.original.decreases === 0 ? "—" : null}
        </span>
      ),
      meta: {
        label: "Changes",
        lowPriority: true,
        csv: (entry) => `${entry.increases} up, ${entry.decreases} down`,
      },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => {
        const style = PRICE_LIST_STATUS[row.original.status];
        return (
          <span className="flex flex-wrap items-center gap-1">
            <StatusBadge status={style.status} label={style.label} />
            {row.original.proposedBySupplier ? <Badge tone="info">From the supplier</Badge> : null}
          </span>
        );
      },
      meta: { label: "Status", csv: (entry) => PRICE_LIST_STATUS[entry.status].label },
    },
  ];
  return (
    <>
      <PageHeader
        title="Supplier price lists"
        description="New costs from suppliers, checked against what was paid before and approved by someone else before they apply."
        primaryAction={
          can("price_list.manage") ? (
            <Button asChild>
              <Link href="/purchasing/price-lists/new">
                <Plus aria-hidden />
                New price list
              </Link>
            </Button>
          ) : undefined
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(entry) => entry.id}
        onOpen={(entry) => router.push(route(entry.id))}
        caption="Supplier price lists"
        exportName="supplier-price-lists"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status || "any",
                options: [
                  { value: "any", label: "Any status" },
                  ...Object.entries(PRICE_LIST_STATUS).map(([value, style]) => ({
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
          const style = PRICE_LIST_STATUS[entry.status];
          return (
            <div className="flex flex-col gap-1">
              <div className="flex items-start justify-between gap-2">
                <span className="font-medium">{entry.supplier.name}</span>
                <StatusBadge status={style.status} label={style.label} />
              </div>
              {entry.proposedBySupplier ? (
                <Badge tone="info" className="self-start">
                  From the supplier
                </Badge>
              ) : null}
              <span className="text-sm">
                From {formatDate(entry.effectiveFrom)} · {entry.lines.length} product
                {entry.lines.length === 1 ? "" : "s"}
              </span>
              <span className="text-sm text-muted-foreground">
                {entry.increases} up · {entry.decreases} down
              </span>
            </div>
          );
        }}
        empty={
          <EmptyState
            icon={Tags}
            title="No supplier price lists"
            description="Record a supplier's new costs here; once approved they fill purchase orders and requisitions."
          />
        }
      />
    </>
  );
}

/** SRM-11: one price list — each cost against the one before it, and the decision. */
export function PriceListPage({ id }: { id: string }) {
  const { can, me } = useSession();
  const router = useRouter();
  const mutation = useProcurementMutation<SupplierPriceListDto>();
  const list = useQuery({
    queryKey: procurementKeys.one("price-lists", id),
    queryFn: () => api.get<SupplierPriceListDto>(`/supplier-price-lists/${encodeURIComponent(id)}`),
  });
  const file = useQuery({
    queryKey: ["files", list.data?.file?.id ?? ""],
    queryFn: () => api.get<FileDto>(`/files/${list.data?.file?.id ?? ""}`),
    enabled: Boolean(list.data?.file),
  });
  const [confirm, setConfirm] = useState<"approve" | "reject" | null>(null);
  const crumbs = [{ label: "Price lists", href: "/purchasing/price-lists" }];
  if (list.isPending || list.isError)
    return (
      <>
        <PageHeader title="Supplier price list" breadcrumbs={crumbs} />
        {list.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        )}
      </>
    );
  const data = list.data;
  const style = PRICE_LIST_STATUS[data.status];
  // D-272: the owner may decide a list they prepared (a self-approval); anyone else may not.
  const own = approvalByMaker(me, [data.createdBy?.id]);
  const approver = can("price_list.approve") && own.allowed;
  const send = () =>
    mutation.mutate(
      { method: "post", path: `/supplier-price-lists/${data.id}/submit` },
      {
        onSuccess: () => toast.success("Sent for approval"),
        onError: (failure) => toast.error(errorMessage(failure)),
      },
    );
  const primary =
    data.status === "draft" && can("price_list.manage") ? (
      <Button onClick={send} disabled={mutation.isPending} aria-busy={mutation.isPending}>
        <Send aria-hidden />
        Send for approval
      </Button>
    ) : data.status === "submitted" && approver ? (
      <Button onClick={() => setConfirm("approve")}>
        <Check aria-hidden />
        Approve
      </Button>
    ) : undefined;
  return (
    <>
      <DocumentPage
        title={data.supplier.name}
        breadcrumbs={[
          ...crumbs,
          { label: `${data.supplier.name} · ${formatDate(data.effectiveFrom)}` },
        ]}
        status={
          <>
            <StatusBadge status={style.status} label={style.label} />
            {data.proposedBySupplier ? <Badge tone="info">Proposed by the supplier</Badge> : null}
          </>
        }
        facts={[
          { label: "Costs from", value: formatDate(data.effectiveFrom) },
          { label: "Changes", value: `${data.increases} up · ${data.decreases} down` },
          ...(data.createdBy
            ? [
                {
                  label: "Prepared by",
                  value: `${data.createdBy.name}, ${formatDateTime(data.createdAt)}`,
                },
              ]
            : []),
          ...(data.decidedBy
            ? [
                {
                  label: data.status === "rejected" ? "Rejected" : "Approved",
                  value: `${data.decidedBy.name}${data.decidedAt ? `, ${formatDateTime(data.decidedAt)}` : ""}${data.decisionNote ? ` — ${data.decisionNote}` : ""}`,
                },
              ]
            : []),
          ...(file.data
            ? [
                {
                  label: "Sheet",
                  value: (
                    <a href={file.data.url} target="_blank" rel="noreferrer" className="underline">
                      Open the supplier&apos;s sheet
                    </a>
                  ),
                },
              ]
            : []),
        ]}
        primaryAction={primary}
        actions={[
          ...(data.status === "draft" && can("price_list.manage")
            ? [
                {
                  label: "Change the draft",
                  icon: Pencil,
                  onSelect: () => router.push(`${route(data.id)}/edit`),
                },
              ]
            : []),
          ...(data.status === "submitted" && approver
            ? [
                {
                  label: "Reject",
                  icon: X,
                  destructive: true,
                  onSelect: () => setConfirm("reject"),
                },
              ]
            : []),
        ]}
        tabs={[
          {
            value: "lines",
            label: `Costs (${data.lines.length})`,
            content: (
              <div className="flex flex-col gap-3">
                {data.note ? <p className="text-sm">Note: {data.note}</p> : null}
                {data.status === "submitted" && approver && own.self ? <SelfApprovalNote /> : null}
                {data.status === "submitted" && can("price_list.approve") && !approver ? (
                  <p className="text-sm text-muted-foreground">
                    You prepared this list: someone else approves it.
                  </p>
                ) : null}
                <ul className="flex flex-col divide-y rounded-md border text-sm">
                  {data.lines.map((line) => (
                    <li
                      key={line.variant.id}
                      className="flex flex-wrap items-center gap-x-4 gap-y-1 p-3"
                    >
                      <span className="flex min-w-0 flex-1 basis-48 flex-col">
                        <span className="font-medium">{itemName(line.variant)}</span>
                        <span className="font-mono text-xs text-muted-foreground">
                          {line.variant.sku}
                        </span>
                      </span>
                      <span className="tabular-nums text-muted-foreground">
                        {line.previousCostPaisa === null ? (
                          "—"
                        ) : (
                          <Money value={paisa(line.previousCostPaisa)} />
                        )}{" "}
                        →
                      </span>
                      <Money value={paisa(line.costPaisa)} className="font-medium" />
                      <Badge
                        tone={
                          line.changeBp === null || line.changeBp === 0
                            ? "neutral"
                            : line.changeBp > 0
                              ? "warning"
                              : "success"
                        }
                      >
                        {changeText(line.changeBp)}
                      </Badge>
                    </li>
                  ))}
                </ul>
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "supplier_price_list", entityId: data.id }}
      />
      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(open) => (open ? null : setConfirm(null))}
        title={confirm === "approve" ? "Approve these costs?" : "Reject this price list?"}
        description={
          confirm === "approve"
            ? `From ${formatDate(data.effectiveFrom)} they are the costs to expect from ${data.supplier.name}: requisitions and new purchase orders use them.`
            : "The costs do not apply. Say why."
        }
        confirmLabel={confirm === "approve" ? "Approve" : "Reject"}
        destructive={confirm === "reject"}
        requireReason={confirm === "reject"}
        pending={mutation.isPending}
        onConfirm={(reason) =>
          mutation.mutate(
            confirm === "approve"
              ? {
                  method: "post",
                  path: `/supplier-price-lists/${data.id}/approve`,
                  body: { note: null },
                }
              : {
                  method: "post",
                  path: `/supplier-price-lists/${data.id}/reject`,
                  body: { reason },
                },
            {
              onSuccess: () => {
                toast.success(
                  confirm === "approve" ? "Price list approved" : "Price list rejected",
                );
                setConfirm(null);
              },
              onError: (failure) => toast.error(errorMessage(failure)),
            },
          )
        }
      />
    </>
  );
}

export function PriceListEdit({ id }: { id: string }) {
  const list = useQuery({
    queryKey: procurementKeys.one("price-lists", id),
    queryFn: () => api.get<SupplierPriceListDto>(`/supplier-price-lists/${encodeURIComponent(id)}`),
  });
  if (list.isPending) return <PageSkeleton />;
  if (list.isError) return <ErrorState error={list.error} onRetry={() => void list.refetch()} />;
  return <PriceListForm list={list.data} />;
}

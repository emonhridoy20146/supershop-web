"use client";

import {
  FARM_GRADES,
  formatPercentBp,
  paisa,
  uuidv7,
  type CatalogSearchResultDto,
  type FarmCollectionDto,
  type FarmerDto,
  type FarmGrade,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { HandCoins, Plus, Sprout, Trash2 } from "lucide-react";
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
import { Money, Qty } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { QtyInput } from "@/components/qty-input";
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
import { searchResultName } from "@/features/inventory/line-items";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { searchCatalog } from "@/features/suppliers/api";
import { ApiError } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import {
  collectionRoute,
  farmerRoute,
  farmKeys,
  payoutRoute,
  searchFarmers,
  useBenchmarks,
  useCollection,
  useFarmMutation,
} from "./api";
import { collectionProblem, farmToday, lineQty, priceLines, type DraftLine } from "./model";
import { useBranchLock } from "@/features/handheld/branch-lock";

export function PaidBadge({ paid }: { paid: boolean }) {
  return paid ? <Badge tone="success">Paid</Badge> : <Badge tone="warning">Unpaid</Badge>;
}

const columns: ColumnDef<FarmCollectionDto>[] = [
  {
    id: "collectedOn",
    header: "Date",
    cell: ({ row }) => (
      <Link
        href={collectionRoute(row.original.id)}
        className="whitespace-nowrap font-medium tabular-nums hover:underline"
      >
        {formatDate(row.original.collectedOn)}
      </Link>
    ),
    meta: { label: "Date", sortField: "collectedOn", csv: (row) => row.collectedOn },
  },
  {
    id: "farmer",
    header: "Farmer",
    cell: ({ row }) => (
      <span className="flex min-w-32 flex-col">
        <span className="font-medium">{row.original.farmer.name}</span>
        <span className="font-mono text-xs text-muted-foreground">{row.original.farmer.code}</span>
      </span>
    ),
    meta: { label: "Farmer", csv: (row) => row.farmer.name },
  },
  {
    id: "centre",
    header: "Centre",
    cell: ({ row }) => row.original.branch.code,
    meta: { label: "Centre", csv: (row) => row.branch.code },
  },
  {
    id: "produce",
    header: "Produce",
    cell: ({ row }) => (
      <span className="line-clamp-2 min-w-40 text-sm">
        {row.original.lines.map((line) => `${line.variant.name} (${line.grade})`).join(", ")}
      </span>
    ),
    meta: {
      label: "Produce",
      lowPriority: true,
      csv: (row) => row.lines.map((line) => `${line.variant.name} ${line.grade}`).join("; "),
    },
  },
  {
    id: "receipt",
    header: "Receipt",
    cell: ({ row }) =>
      row.original.goodsReceipt ? (
        <Link
          href={`/purchasing/receipts/${row.original.goodsReceipt.id}`}
          className="font-mono hover:underline"
        >
          {row.original.goodsReceipt.number ?? "Draft"}
        </Link>
      ) : (
        "—"
      ),
    meta: {
      label: "Receipt",
      lowPriority: true,
      csv: (row) => row.goodsReceipt?.number ?? "",
    },
  },
  {
    id: "total",
    header: "Total",
    cell: ({ row }) => <Money value={paisa(row.original.totalPaisa)} />,
    meta: { label: "Total", align: "right", csv: (row) => row.totalPaisa / 100 },
  },
  {
    id: "paid",
    header: "Status",
    cell: ({ row }) => <PaidBadge paid={row.original.paid} />,
    meta: { label: "Status", csv: (row) => (row.paid ? "paid" : "unpaid") },
  },
];

/** PUR-13: produce bought from farmers at the collection centres. */
export function FarmCollectionsList() {
  const router = useRouter();
  const { can, me } = useSession();
  const screen = useListScreen<FarmCollectionDto>({
    screen: "farm.collections",
    path: "/farm-collections",
    queryKey: (query) => farmKeys.collections(query),
    sort: "-collectedOn",
    filters: { branchId: "", paid: "", from: "", to: "" },
  });
  const { state, update } = screen;
  const receive = can("farm.collect") ? (
    <Button asChild>
      <Link href="/purchasing/farm/collections/new">
        <Plus aria-hidden />
        Receive produce
      </Link>
    </Button>
  ) : undefined;
  return (
    <>
      <PageHeader
        title="Farm collections"
        description="Produce received from farmers, graded and priced at the day's benchmark; each becomes a posted goods receipt and is paid to the farmer's wallet."
        primaryAction={receive}
        actions={
          can("farm.payout")
            ? [
                {
                  label: "Pay farmers",
                  icon: HandCoins,
                  onSelect: () => router.push("/purchasing/farm/payouts/new"),
                },
              ]
            : []
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(row) => row.id}
        onOpen={(row) => router.push(collectionRoute(row.id))}
        caption="Farm collections"
        exportName="farm-collections"
        toolbar={
          <FilterBar
            dateRange={{
              from: state.filters.from ?? "",
              to: state.filters.to ?? "",
              onChange: ({ from, to }) => update({ from, to }),
            }}
            filters={[
              {
                key: "branchId",
                label: "Centre",
                value: state.filters.branchId ?? "",
                options: [
                  { value: "", label: "Every centre" },
                  ...(me?.branches ?? []).map((branch) => ({
                    value: branch.id,
                    label: `${branch.code} · ${branch.name}`,
                  })),
                ],
                onChange: (branchId) => update({ branchId }),
              },
              {
                key: "paid",
                label: "Paid",
                value: state.filters.paid ?? "",
                options: [
                  { value: "", label: "Paid or not" },
                  { value: "false", label: "Unpaid" },
                  { value: "true", label: "Paid" },
                ],
                onChange: (paid) => update({ paid }),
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
              <span className="font-medium">{row.farmer.name}</span>
              <PaidBadge paid={row.paid} />
            </div>
            <span className="text-sm text-muted-foreground">
              {row.lines.map((line) => `${line.variant.name} (${line.grade})`).join(", ")}
            </span>
            <span className="flex flex-wrap justify-between gap-x-2 text-sm text-muted-foreground">
              <span>
                {formatDate(row.collectedOn)} · {row.branch.code}
              </span>
              <Money value={paisa(row.totalPaisa)} className="text-foreground" />
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Sprout}
            title={screen.filtered ? "No collections match" : "No produce received yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Set the day's benchmark prices, then receive produce from farmers."
            }
            action={
              screen.filtered ? (
                <Button variant="outline" onClick={screen.clearFilters}>
                  Clear filters
                </Button>
              ) : (
                receive
              )
            }
          />
        }
      />
    </>
  );
}

const GRADE_HELP = "A is the best; B and C pay less of the benchmark.";

function newLine(): DraftLine {
  return { key: uuidv7(), variant: null, grade: "A", qtyMilli: null };
}

/**
 * PUR-13: produce weighed and graded at the centre, priced at today's benchmark. On a handheld
 * (`/m/farm`) the form clears for the next farmer instead of opening the collection.
 */
export function FarmCollectionNew({ handheld = false }: { handheld?: boolean }) {
  const router = useRouter();
  const { me, activeBranch } = useSession();
  const mutation = useFarmMutation<FarmCollectionDto>();
  const [id, setId] = useState(uuidv7);
  const [last, setLast] = useState<FarmCollectionDto | null>(null);
  const [today] = useState(farmToday);
  const [branchId, setBranchId] = useState(activeBranch?.id ?? me?.branches[0]?.id ?? "");
  const [farmer, setFarmer] = useState<FarmerDto | null>(null);
  const [lines, setLines] = useState<DraftLine[]>(() => [newLine()]);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  // On the handheld the centre is the branch the handheld works in (the switcher at the top).
  const centreId = handheld ? (activeBranch?.id ?? "") : branchId;
  useBranchLock(
    farmer !== null || lines.some((line) => line.variant !== null)
      ? "A collection is being entered. Save or clear it, then change branch."
      : null,
  );
  const benchmarks = useBenchmarks(centreId || null, today);
  const priced = priceLines(lines, benchmarks.data ?? []);
  const byKey = new Map(priced.lines.map((line) => [line.key, line]));
  const setLine = (key: string, patch: Partial<DraftLine>) =>
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  const missingNames = lines
    .filter((line) => line.variant && priced.missing.includes(line.variant.id))
    .map((line) => line.variant?.name ?? "");
  const crumbs = [{ label: "Farm collections", href: "/purchasing/farm" }];

  const dirty = farmer !== null || lines.some((line) => line.variant !== null);
  return (
    <>
      {handheld ? (
        <p className="mb-4 text-sm text-muted-foreground">
          Weighed and graded here; priced at today&apos;s benchmark ({formatDate(today)}).
        </p>
      ) : (
        <PageHeader
          title="Receive produce"
          description={`Weighed and graded at the centre; priced at today's benchmark (${formatDate(today)}).`}
          breadcrumbs={[...crumbs, { label: "Receive" }]}
        />
      )}
      {last ? (
        <Alert tone="success" title={`Received from ${last.farmer.name}`} className="mb-4">
          <Money value={paisa(last.totalPaisa)} /> owed
          {last.goodsReceipt?.number ? ` · ${last.goodsReceipt.number}` : ""}. Next farmer.
        </Alert>
      ) : null}
      <FormLayout
        dirty={dirty}
        pending={mutation.isPending}
        submitLabel="Receive produce"
        onCancel={() => router.push(handheld ? "/m" : "/purchasing/farm")}
        onSubmit={(event) => {
          event.preventDefault();
          if (!centreId) return setProblem("Choose the collection centre");
          if (!farmer) return setProblem("Choose the farmer");
          const lineProblem = collectionProblem(lines);
          if (lineProblem) return setProblem(lineProblem);
          if (priced.missing.length > 0)
            return setProblem(`Set today's benchmark price first: ${missingNames.join(", ")}`);
          setProblem(null);
          mutation.mutate(
            {
              method: "post",
              path: "/farm-collections",
              body: {
                id,
                branchId: centreId,
                farmerId: farmer.id,
                lines: lines.map((line) => ({
                  variantId: line.variant?.id ?? "",
                  grade: line.grade,
                  qtyMilli: line.qtyMilli ?? 0,
                })),
                note: note.trim() || null,
              },
            },
            {
              onSuccess: (saved) => {
                toast.success(
                  `Received from ${saved.farmer.name}${saved.goodsReceipt?.number ? ` · ${saved.goodsReceipt.number}` : ""}`,
                );
                if (!handheld) return router.push(collectionRoute(saved.id));
                setLast(saved);
                setId(uuidv7());
                setFarmer(null);
                setLines([newLine()]);
                setNote("");
              },
              onError: (failure) =>
                setProblem(
                  failure instanceof ApiError && failure.rule === "FARM_BENCHMARK_MISSING"
                    ? "Today's benchmark price is missing for a product; set it and try again."
                    : errorMessage(failure),
                ),
            },
          );
        }}
        error={<FormError message={problem} />}
      >
        <FormSection title="From">
          <div className="grid gap-3 sm:grid-cols-2">
            {handheld ? (
              <Field
                id="collection-centre"
                label="Collection centre"
                hint="The branch at the top of the screen. Change it there."
              >
                <p id="collection-centre" className="text-sm font-medium">
                  {activeBranch ? `${activeBranch.code} · ${activeBranch.name}` : "No branch"}
                </p>
              </Field>
            ) : (
              <Field id="collection-centre" label="Collection centre" required>
                <SelectControl
                  id="collection-centre"
                  value={branchId}
                  onChange={setBranchId}
                  placeholder="Centre"
                  options={(me?.branches ?? []).map((branch) => ({
                    value: branch.id,
                    label: `${branch.code} · ${branch.name}`,
                  }))}
                />
              </Field>
            )}
            <Field id="collection-farmer" label="Farmer" required>
              <EntityPicker<FarmerDto>
                id="collection-farmer"
                value={farmer}
                onChange={setFarmer}
                search={searchFarmers}
                getKey={(entry) => entry.id}
                renderOption={(entry) => (
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate">{entry.name}</span>
                    <span className="font-mono text-xs text-muted-foreground">
                      {entry.code}
                      {entry.address ? ` · ${entry.address}` : ""}
                    </span>
                  </span>
                )}
                renderValue={(entry) => `${entry.code} · ${entry.name}`}
                placeholder="Search name, code or mobile"
                queryKey={["farm", "farmer-search"]}
              />
            </Field>
          </div>
        </FormSection>
        <FormSection title="Produce" description={GRADE_HELP}>
          {benchmarks.isError ? (
            <ErrorState error={benchmarks.error} onRetry={() => void benchmarks.refetch()} />
          ) : benchmarks.data && benchmarks.data.length === 0 ? (
            <Alert tone="warning" title="No benchmark prices today">
              Produce is priced at today&apos;s benchmark.{" "}
              <Link href="/purchasing/farm/prices" className="underline">
                Set today&apos;s prices
              </Link>
            </Alert>
          ) : missingNames.length > 0 ? (
            <Alert tone="warning" title="No benchmark price today">
              {missingNames.join(", ")}.{" "}
              <Link href="/purchasing/farm/prices" className="underline">
                Set today&apos;s prices
              </Link>
            </Alert>
          ) : null}
          <ol className="flex flex-col gap-3" aria-label="Produce received">
            {lines.map((line, index) => {
              const price = byKey.get(line.key);
              const prefix = `collection-line-${index + 1}`;
              return (
                <li
                  key={line.key}
                  className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
                >
                  <Field id={`${prefix}-product`} label={`Product ${index + 1}`} required>
                    <EntityPicker<CatalogSearchResultDto>
                      create={CREATE_PRODUCT}
                      id={`${prefix}-product`}
                      value={null}
                      onChange={(result) =>
                        setLine(line.key, {
                          variant: result
                            ? {
                                id: result.variantId,
                                name: searchResultName(result),
                                sku: result.sku,
                                unitCode: result.unitCode,
                              }
                            : null,
                        })
                      }
                      search={searchCatalog}
                      getKey={(result) => result.variantId}
                      renderOption={(result) => (
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate">{searchResultName(result)}</span>
                          <span className="font-mono text-xs text-muted-foreground">
                            {result.sku}
                          </span>
                        </span>
                      )}
                      renderValue={(result) => searchResultName(result)}
                      placeholder={line.variant ? line.variant.name : "Search product"}
                      queryKey={["farm", "product-search"]}
                    />
                  </Field>
                  <Field id={`${prefix}-grade`} label="Grade" required>
                    <SelectControl
                      id={`${prefix}-grade`}
                      value={line.grade}
                      onChange={(value) => setLine(line.key, { grade: value as FarmGrade })}
                      placeholder="Grade"
                      options={FARM_GRADES.map((grade) => ({
                        value: grade,
                        label: `Grade ${grade}`,
                      }))}
                    />
                  </Field>
                  <Field
                    id={`${prefix}-qty`}
                    label="Weight / quantity"
                    required
                    hint={
                      price?.unitPricePaisa != null ? (
                        <>
                          <Money value={price.unitPricePaisa} /> per{" "}
                          {line.variant?.unitCode ?? "unit"}
                          {price.totalPaisa != null ? (
                            <>
                              {" "}
                              · <Money value={price.totalPaisa} />
                            </>
                          ) : null}
                        </>
                      ) : undefined
                    }
                  >
                    <QtyInput
                      id={`${prefix}-qty`}
                      value={line.qtyMilli}
                      onChange={(value) => setLine(line.key, { qtyMilli: value })}
                      unit={line.variant?.unitCode ?? ""}
                      allowsFraction
                    />
                  </Field>
                  <div className="flex items-end">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={lines.length === 1}
                      onClick={() =>
                        setLines((current) => current.filter((entry) => entry.key !== line.key))
                      }
                      aria-label={`Remove product ${index + 1}`}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ol>
          <Button
            type="button"
            variant="outline"
            className="self-start"
            disabled={lines.length >= 50}
            onClick={() => setLines((current) => [...current, newLine()])}
          >
            <Plus aria-hidden />
            Add a product
          </Button>
          <Field id="collection-note" label="Note" hint="Optional">
            <Input
              id="collection-note"
              value={note}
              maxLength={300}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
          <p
            className="flex items-baseline justify-between gap-2 rounded-md border p-3 text-sm"
            role="status"
          >
            <span className="text-muted-foreground">Owed to the farmer</span>
            <Money value={priced.totalPaisa} className="text-base font-semibold" />
          </p>
        </FormSection>
      </FormLayout>
    </>
  );
}

/** One collection: what was received, at which grade and price, its receipt and payout. */
export function FarmCollectionPage({ id }: { id: string }) {
  const collection = useCollection(id);
  const crumbs = [{ label: "Farm collections", href: "/purchasing/farm" }];
  if (collection.isPending || collection.isError)
    return (
      <>
        <PageHeader title="Farm collection" breadcrumbs={crumbs} />
        {collection.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={collection.error} onRetry={() => void collection.refetch()} />
        )}
      </>
    );
  const data = collection.data;
  return (
    <DocumentPage
      title={`${data.farmer.name} · ${formatDate(data.collectedOn)}`}
      breadcrumbs={[...crumbs, { label: formatDate(data.collectedOn) }]}
      status={<PaidBadge paid={data.paid} />}
      facts={[
        {
          label: "Farmer",
          value: (
            <Link href={farmerRoute(data.farmer.id)} className="hover:underline">
              {data.farmer.code} · {data.farmer.name}
            </Link>
          ),
        },
        { label: "Centre", value: `${data.branch.code} · ${data.branch.name}` },
        ...(data.goodsReceipt
          ? [
              {
                label: "Receipt",
                value: (
                  <Link
                    href={`/purchasing/receipts/${data.goodsReceipt.id}`}
                    className="font-mono hover:underline"
                  >
                    {data.goodsReceipt.number ?? "Draft"}
                  </Link>
                ),
              },
            ]
          : []),
        ...(data.payoutId
          ? [
              {
                label: "Payout",
                value: (
                  <Link href={payoutRoute(data.payoutId)} className="hover:underline">
                    Open the payout
                  </Link>
                ),
              },
            ]
          : []),
        { label: "Total", value: <Money value={paisa(data.totalPaisa)} /> },
      ]}
      tabs={[
        {
          value: "lines",
          label: "Produce",
          content: (
            <div className="flex flex-col gap-3">
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <caption className="sr-only">Produce received</caption>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>Product</TableHead>
                      <TableHead>Grade</TableHead>
                      <TableHead className="text-right">Quantity</TableHead>
                      <TableHead className="text-right">Benchmark</TableHead>
                      <TableHead className="text-right">Paid at</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.lines.map((line, index) => (
                      <TableRow key={`${line.variant.id}-${index}`}>
                        <TableCell>
                          <span className="flex min-w-36 flex-col">
                            <span className="font-medium">{line.variant.name}</span>
                            <span className="font-mono text-xs text-muted-foreground">
                              {line.variant.sku}
                            </span>
                          </span>
                        </TableCell>
                        <TableCell>
                          {line.grade}{" "}
                          <span className="text-xs text-muted-foreground">
                            ({formatPercentBp(line.gradeFactorBp)}%)
                          </span>
                        </TableCell>
                        <TableCell className="text-right">
                          <Qty value={lineQty(line.qtyMilli)} />
                        </TableCell>
                        <TableCell className="text-right">
                          <Money value={paisa(line.benchmarkPaisa)} />
                        </TableCell>
                        <TableCell className="text-right">
                          <Money value={paisa(line.unitPricePaisa)} />
                        </TableCell>
                        <TableCell className="text-right">
                          <Money value={paisa(line.lineTotalPaisa)} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              {data.note ? (
                <p className="text-sm text-muted-foreground">Note: {data.note}</p>
              ) : null}
              <p className="text-sm text-muted-foreground">
                Received {formatDateTime(data.createdAt)}
                {data.createdBy ? ` by ${data.createdBy.name}` : ""}
              </p>
            </div>
          ),
        },
      ]}
      timeline={{ entityType: "farm_collection", entityId: data.id }}
    />
  );
}

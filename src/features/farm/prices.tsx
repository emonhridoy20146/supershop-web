"use client";

import {
  FARM_GRADES,
  paisa,
  type CatalogSearchResultDto,
  type FarmBenchmarkDto,
  type Paisa,
} from "@supershop/shared";
import { Scale, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { EntityPicker, CREATE_PRODUCT } from "@/components/entity-picker";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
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
import { searchCatalog } from "@/features/suppliers/api";
import { formatDate } from "@/lib/format";
import { useBenchmarks, useFarmMutation } from "./api";
import { farmToday } from "./model";

interface PriceRow {
  readonly variant: { readonly id: string; readonly name: string; readonly sku: string };
  readonly saved: FarmBenchmarkDto | null;
  readonly pricePaisa: Paisa | null;
}

/** PUR-13: the day's benchmark price per product at a collection centre; grades pay a share of it. */
export function FarmPricesScreen() {
  const { me, activeBranch, can } = useSession();
  const [today] = useState(farmToday);
  const [branchId, setBranchId] = useState(activeBranch?.id ?? me?.branches[0]?.id ?? "");
  const [date, setDate] = useState(today);
  const benchmarks = useBenchmarks(branchId || null, date);
  const editable = can("farm.manage") && date >= today;
  return (
    <>
      <PageHeader
        title="Benchmark prices"
        description="What a kilo (or piece) of each product is worth at the centre today. Grade A pays the benchmark; lower grades pay the share set in the purchasing rules."
      />
      <div className="mb-4 grid gap-3 sm:max-w-xl sm:grid-cols-2">
        <Field id="prices-centre" label="Collection centre">
          <SelectControl
            id="prices-centre"
            value={branchId}
            onChange={setBranchId}
            placeholder="Centre"
            options={(me?.branches ?? []).map((branch) => ({
              value: branch.id,
              label: `${branch.code} · ${branch.name}`,
            }))}
          />
        </Field>
        <Field id="prices-date" label="Day">
          <Input
            id="prices-date"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value || today)}
          />
        </Field>
      </div>
      {!branchId ? (
        <EmptyState icon={Scale} title="Choose a centre" description="Prices are set per centre." />
      ) : benchmarks.isPending ? (
        <PageSkeleton rows={4} />
      ) : benchmarks.isError ? (
        <ErrorState error={benchmarks.error} onRetry={() => void benchmarks.refetch()} />
      ) : (
        <PricesEditor
          key={`${branchId}-${date}-${benchmarks.dataUpdatedAt}`}
          branchId={branchId}
          date={date}
          today={today}
          rows={benchmarks.data}
          editable={editable}
        />
      )}
    </>
  );
}

function PricesEditor({
  branchId,
  date,
  today,
  rows,
  editable,
}: {
  branchId: string;
  date: string;
  today: string;
  rows: readonly FarmBenchmarkDto[];
  editable: boolean;
}) {
  const mutation = useFarmMutation<FarmBenchmarkDto[]>();
  const [draft, setDraft] = useState<PriceRow[]>(() =>
    rows.map((row) => ({ variant: row.variant, saved: row, pricePaisa: paisa(row.pricePaisa) })),
  );
  const [problem, setProblem] = useState<string | null>(null);
  const changed = draft.filter(
    (row) => row.pricePaisa !== null && row.pricePaisa !== row.saved?.pricePaisa,
  );
  const past = date < today;
  if (!editable && rows.length === 0)
    return (
      <EmptyState
        icon={Scale}
        title={`No prices for ${formatDate(date)}`}
        description={
          past
            ? "No benchmark was set at this centre that day."
            : "Someone who manages farm buying sets them."
        }
      />
    );
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const blank = draft.findIndex((row) => row.pricePaisa === null || row.pricePaisa <= 0);
        if (blank >= 0) return setProblem(`Enter the price of ${draft[blank]?.variant.name ?? ""}`);
        if (changed.length === 0) return setProblem("Nothing has changed");
        setProblem(null);
        mutation.mutate(
          {
            method: "put",
            path: "/farm-benchmarks",
            body: {
              branchId,
              priceDate: date,
              prices: changed.map((row) => ({
                variantId: row.variant.id,
                pricePaisa: row.pricePaisa ?? 0,
              })),
            },
          },
          {
            onSuccess: () =>
              toast.success(
                `${changed.length} price${changed.length === 1 ? "" : "s"} set for ${formatDate(date)}`,
              ),
            onError: (failure) => setProblem(errorMessage(failure)),
          },
        );
      }}
    >
      {past ? (
        <Alert tone="info" title="A past day">
          Prices of a day already gone stay as they were.
        </Alert>
      ) : null}
      {draft.length === 0 ? (
        <EmptyState
          icon={Scale}
          title={`No prices for ${formatDate(date)} yet`}
          description="Add each product the centre buys today with its price per unit."
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <caption className="sr-only">Benchmark prices</caption>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Product</TableHead>
                <TableHead className="text-right">Benchmark</TableHead>
                {FARM_GRADES.map((grade) => (
                  <TableHead key={grade} className="text-right">
                    Grade {grade}
                  </TableHead>
                ))}
                {editable ? (
                  <TableHead className="w-10">
                    <span className="sr-only">Remove</span>
                  </TableHead>
                ) : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {draft.map((row) => (
                <TableRow key={row.variant.id}>
                  <TableCell>
                    <span className="flex min-w-36 flex-col">
                      <span className="font-medium">{row.variant.name}</span>
                      <span className="font-mono text-xs text-muted-foreground">
                        {row.variant.sku}
                        {row.saved?.setBy ? ` · set by ${row.saved.setBy.name}` : ""}
                      </span>
                    </span>
                  </TableCell>
                  <TableCell className="text-right">
                    {editable ? (
                      <MoneyInput
                        aria-label={`Benchmark of ${row.variant.name}`}
                        className="ml-auto w-32"
                        value={row.pricePaisa}
                        onChange={(value) =>
                          setDraft((current) =>
                            current.map((entry) =>
                              entry.variant.id === row.variant.id
                                ? { ...entry, pricePaisa: value }
                                : entry,
                            ),
                          )
                        }
                      />
                    ) : row.pricePaisa === null ? (
                      "—"
                    ) : (
                      <Money value={row.pricePaisa} />
                    )}
                  </TableCell>
                  {FARM_GRADES.map((grade) => (
                    <TableCell key={grade} className="text-right text-muted-foreground">
                      {row.saved && row.saved.pricePaisa === row.pricePaisa ? (
                        <Money value={paisa(row.saved.gradePrices[grade])} />
                      ) : (
                        "—"
                      )}
                    </TableCell>
                  ))}
                  {editable ? (
                    <TableCell>
                      {row.saved ? null : (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove ${row.variant.name}`}
                          onClick={() =>
                            setDraft((current) =>
                              current.filter((entry) => entry.variant.id !== row.variant.id),
                            )
                          }
                        >
                          <Trash2 aria-hidden />
                        </Button>
                      )}
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {editable ? (
        <>
          <Field
            id="prices-add"
            label="Add a product"
            hint="Grade prices show once the benchmark is saved."
          >
            <EntityPicker<CatalogSearchResultDto>
              create={CREATE_PRODUCT}
              id="prices-add"
              value={null}
              onChange={(result) => {
                if (!result) return;
                if (draft.some((row) => row.variant.id === result.variantId))
                  return setProblem(`${searchResultName(result)} is already listed`);
                setProblem(null);
                setDraft((current) => [
                  ...current,
                  {
                    variant: {
                      id: result.variantId,
                      name: searchResultName(result),
                      sku: result.sku,
                    },
                    saved: null,
                    pricePaisa: null,
                  },
                ]);
              }}
              search={searchCatalog}
              getKey={(result) => result.variantId}
              renderOption={(result) => (
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{searchResultName(result)}</span>
                  <span className="font-mono text-xs text-muted-foreground">{result.sku}</span>
                </span>
              )}
              renderValue={(result) => searchResultName(result)}
              placeholder="Search product"
              queryKey={["farm", "price-product-search"]}
            />
          </Field>
          <FormError message={problem} />
          <div className="flex justify-end">
            <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
              {mutation.isPending ? "Saving…" : "Save prices"}
            </Button>
          </div>
        </>
      ) : null}
    </form>
  );
}

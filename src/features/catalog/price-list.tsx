"use client";

import { formatBDT, paisa, type PriceListDto } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { ListOrdered, Printer } from "lucide-react";
import { useState } from "react";
import { PageHeader } from "@/components/page-header";
import { PrintRoot } from "@/components/print-root";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useSession } from "@/features/auth/session";
import { SelectControl } from "@/features/settings/form-controls";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { useAllCategories } from "./api";

const money = (value: number | null) => (value === null ? "—" : formatBDT(paisa(value)));

/** The list as printed for the notice board: black on white, every row, "last updated" on top. */
function PrintedList({ list, categoryName }: { list: PriceListDto; categoryName: string | null }) {
  return (
    <div className="bg-paper p-[8mm] text-[9pt] text-ink">
      <h1 className="text-[14pt] font-bold">
        Price list · {list.branch.name}
        {categoryName ? ` · ${categoryName}` : ""}
      </h1>
      <p className="mb-2">
        Last updated {list.lastUpdatedAt ? formatDateTime(list.lastUpdatedAt) : "—"} · printed{" "}
        {formatDateTime(list.generatedAt)}
      </p>
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b-2 border-ink text-left">
            <th className="py-1 pr-2">Item</th>
            <th className="py-1 pr-2">Unit</th>
            <th className="py-1 pr-2 text-right">Price</th>
            <th className="py-1 pr-2 text-right">MRP</th>
            <th className="py-1 text-right">Govt. max</th>
          </tr>
        </thead>
        <tbody>
          {list.rows.map((row) => (
            <tr key={row.variantId} className="border-b border-ink/30 break-inside-avoid">
              <td className="py-0.5 pr-2">{row.name}</td>
              <td className="py-0.5 pr-2">{row.unitCode}</td>
              <td className="py-0.5 pr-2 text-right font-semibold tabular-nums">
                {money(row.pricePaisa)}
              </td>
              <td className="py-0.5 pr-2 text-right tabular-nums">{money(row.mrpPaisa)}</td>
              <td className="py-0.5 text-right tabular-nums">
                {money(row.governmentMaxPricePaisa)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** PRC-11: the branch's price list with when it last changed, to print for the shop floor. */
export function PriceList() {
  const { activeBranch, me } = useSession();
  const [branchId, setBranchId] = useState(activeBranch?.id ?? "");
  const [categoryId, setCategoryId] = useState("");
  const categories = useAllCategories("active");
  const list = useQuery({
    queryKey: ["price-list", branchId, categoryId],
    queryFn: () =>
      api.get<PriceListDto>("/price-list", {
        query: { ...(branchId ? { branchId } : {}), ...(categoryId ? { categoryId } : {}) },
      }),
  });
  const categoryName =
    categories.data?.find((category) => category.id === categoryId)?.path.join(" › ") ?? null;
  return (
    <>
      <PageHeader
        title="Price list"
        description="Every item's shelf price at a branch, as the counters charge it, with its MRP and any government maximum."
        primaryAction={
          list.data && list.data.rows.length > 0 ? (
            <Button onClick={() => window.print()}>
              <Printer aria-hidden />
              Print
            </Button>
          ) : undefined
        }
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:max-w-2xl">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="price-list-branch" className="text-sm font-medium">
            Branch
          </label>
          <SelectControl
            id="price-list-branch"
            value={branchId}
            onChange={setBranchId}
            placeholder="Branch"
            options={me.branches.map((branch) => ({
              value: branch.id,
              label: `${branch.code} · ${branch.name}`,
            }))}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="price-list-category" className="text-sm font-medium">
            Category
          </label>
          <SelectControl
            id="price-list-category"
            value={categoryId}
            onChange={setCategoryId}
            placeholder="Every category"
            noneLabel="Every category"
            options={(categories.data ?? []).map((category) => ({
              value: category.id,
              label: category.path.join(" › "),
            }))}
          />
        </div>
      </div>
      {list.isPending ? (
        <PageSkeleton />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : list.data.rows.length === 0 ? (
        <EmptyState
          icon={ListOrdered}
          title="No items to list"
          description="Nothing sellable is in this category at this branch."
        />
      ) : (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted-foreground">
            {list.data.rows.length.toLocaleString("en-US")} items · last updated{" "}
            {list.data.lastUpdatedAt ? formatDateTime(list.data.lastUpdatedAt) : "—"}
          </p>
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <caption className="sr-only">Price list</caption>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Item</TableHead>
                  <TableHead className="text-right">Price</TableHead>
                  <TableHead className="text-right">MRP</TableHead>
                  <TableHead className="text-right">Govt. max</TableHead>
                  <TableHead>Price changed</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.data.rows.map((row) => (
                  <TableRow key={row.variantId}>
                    <TableCell>
                      <span className="flex min-w-44 flex-col">
                        <span className="font-medium">{row.name}</span>
                        <span className="font-mono text-xs text-muted-foreground">
                          {row.sku} · {row.unitCode}
                        </span>
                      </span>
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {money(row.pricePaisa)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{money(row.mrpPaisa)}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {money(row.governmentMaxPricePaisa)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {row.priceChangedAt ? formatDate(row.priceChangedAt) : "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <PrintRoot page="A4" margin="10mm">
            <PrintedList list={list.data} categoryName={categoryName} />
          </PrintRoot>
        </div>
      )}
    </>
  );
}

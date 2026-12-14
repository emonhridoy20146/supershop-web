"use client";

import {
  CHALLAN_STATUS_LABELS,
  formatQty,
  milliQty,
  paisa,
  type B2bDocLineDto,
  type ChallanStatus,
  type BusinessCustomerDto,
  type CatalogSearchResultDto,
} from "@supershop/shared";
import { Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { EntityPicker, CREATE_PRODUCT } from "@/components/entity-picker";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { QtyInput } from "@/components/qty-input";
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
import { searchResultName } from "@/features/inventory/line-items";
import { SelectControl } from "@/features/settings/form-controls";
import { addressLine } from "@/features/store/address";
import { searchCatalog } from "@/features/suppliers/api";
import { api } from "@/lib/api";
import { addDocLine, belowList, lineName, type DocLine } from "./doc-model";

const PICKER_SIZE = 20;
/** Product, quantity, their price and agreed price come before the total. */
const COLUMNS_BEFORE_TOTAL = 4;

const searchCompanies = async (q: string) =>
  (
    await api.list<BusinessCustomerDto>("/b2b/customers", {
      query: { q, status: "active", pageSize: PICKER_SIZE },
    })
  ).data;

/** A company to quote or sell to (active ones only). */
export function CompanyPicker({
  id,
  value,
  onChange,
  invalid,
}: {
  id: string;
  value: BusinessCustomerDto | null;
  onChange: (company: BusinessCustomerDto | null) => void;
  invalid?: boolean;
}) {
  return (
    <EntityPicker<BusinessCustomerDto>
      id={id}
      value={value}
      onChange={onChange}
      search={searchCompanies}
      getKey={(company) => company.id}
      renderOption={(company) => (
        <span className="flex flex-col">
          <span>{company.legalName}</span>
          <span className="text-xs text-muted-foreground">
            <span className="font-mono">{company.customer.code}</span> · {company.customer.name}
          </span>
        </span>
      )}
      renderValue={(company) => company.legalName}
      placeholder="Search companies"
      queryKey={["b2b", "customers", "search"]}
      invalid={invalid}
    />
  );
}

export function AddressSelect({
  id,
  company,
  value,
  onChange,
}: {
  id: string;
  company: BusinessCustomerDto | null;
  value: string;
  onChange: (addressId: string) => void;
}) {
  return (
    <SelectControl
      id={id}
      value={value}
      onChange={onChange}
      disabled={!company}
      placeholder={company ? "Choose an address" : "Choose the company first"}
      options={(company?.addresses ?? []).map((row) => ({
        value: row.id,
        label: `${row.label} · ${addressLine(row.address) ?? ""}`,
      }))}
    />
  );
}

/** Products, quantities and agreed prices; an empty price means the company's own price. */
export function DocLinesEditor({
  lines,
  onChange,
  problem,
}: {
  lines: readonly DocLine[];
  onChange: (lines: DocLine[]) => void;
  problem: (key: string) => string | undefined;
}) {
  const set = (variantId: string, patch: Partial<DocLine>) =>
    onChange(lines.map((line) => (line.variantId === variantId ? { ...line, ...patch } : line)));
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="doc-add" className="text-sm font-medium">
          Add a product
        </label>
        <EntityPicker<CatalogSearchResultDto>
          create={CREATE_PRODUCT}
          id="doc-add"
          value={null}
          onChange={(item) => (item ? onChange(addDocLine(lines, item)) : null)}
          search={async (q) => (await searchCatalog(q)).filter((item) => item.sellable)}
          getKey={(item) => item.variantId}
          renderOption={(item) => (
            <span className="flex min-w-0 flex-col">
              <span className="truncate">{searchResultName(item)}</span>
              <span className="font-mono text-xs text-muted-foreground">{item.sku}</span>
            </span>
          )}
          renderValue={(item) => searchResultName(item)}
          placeholder="Search for a product"
          queryKey={["catalog", "search"]}
          invalid={Boolean(problem("lines"))}
        />
        {problem("lines") ? (
          <p className="text-xs font-medium text-destructive-strong">{problem("lines")}</p>
        ) : null}
      </div>
      {lines.length > 0 ? (
        <ul className="flex flex-col divide-y rounded-lg border" aria-label="Lines">
          {lines.map((line) => {
            const error = problem(`line.${line.variantId}`);
            return (
              <li key={line.variantId} className="flex flex-col gap-2 p-3">
                <div className="flex flex-wrap items-end gap-3">
                  <span className="flex min-w-40 flex-1 flex-col">
                    <span className="font-medium">{line.name}</span>
                    <span className="text-xs text-muted-foreground">
                      <span className="font-mono">{line.sku}</span>
                      {line.listPricePaisa === null ? null : (
                        <>
                          {" "}
                          · their price <Money value={paisa(line.listPricePaisa)} />
                        </>
                      )}
                    </span>
                  </span>
                  <div className="w-32">
                    <QtyInput
                      aria-label={`Quantity of ${line.name}`}
                      value={line.qtyMilli === null ? null : milliQty(line.qtyMilli)}
                      onChange={(value) => set(line.variantId, { qtyMilli: value })}
                      unit={line.unitCode}
                      allowsFraction={line.allowsFraction}
                      aria-invalid={error ? true : undefined}
                    />
                  </div>
                  <div className="w-36">
                    <MoneyInput
                      aria-label={`Agreed price of ${line.name}`}
                      placeholder="Their price"
                      value={line.agreedPrice}
                      onChange={(agreedPrice) => set(line.variantId, { agreedPrice })}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${line.name}`}
                    onClick={() =>
                      onChange(lines.filter((entry) => entry.variantId !== line.variantId))
                    }
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </div>
                <Input
                  aria-label={`Note on ${line.name}`}
                  placeholder="Note on this line (optional)"
                  value={line.note}
                  onChange={(event) => set(line.variantId, { note: event.target.value })}
                />
                {error ? (
                  <p className="text-xs font-medium text-destructive-strong">{error}</p>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

/** The priced lines of a quote or order: the company's price, the agreed price and the total. */
export function DocLinesTable({
  lines,
  totalPaisa,
  extra,
}: {
  lines: readonly B2bDocLineDto[];
  totalPaisa: number;
  /** A column the order adds (what is delivered). */
  extra?: { header: string; cell: (line: B2bDocLineDto) => ReactNode };
}) {
  return (
    <Table aria-label="Lines">
      <TableHeader>
        <TableRow>
          <TableHead>Product</TableHead>
          <TableHead className="text-right">Quantity</TableHead>
          {extra ? <TableHead className="text-right">{extra.header}</TableHead> : null}
          <TableHead className="text-right">Their price</TableHead>
          <TableHead className="text-right">Agreed</TableHead>
          <TableHead className="text-right">Total</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {lines.map((line) => (
          <TableRow key={line.id}>
            <TableCell>
              <span className="flex flex-col gap-0.5">
                <span>{lineName(line.variant)}</span>
                <span className="font-mono text-xs text-muted-foreground">{line.variant.sku}</span>
                {line.note ? (
                  <span className="text-xs text-muted-foreground">{line.note}</span>
                ) : null}
              </span>
            </TableCell>
            <TableCell className="text-right whitespace-nowrap">
              {formatQty(milliQty(line.qtyMilli))} {line.variant.unitCode}
            </TableCell>
            {extra ? <TableCell className="text-right">{extra.cell(line)}</TableCell> : null}
            <TableCell className="text-right">
              <Money value={paisa(line.listUnitPricePaisa)} />
            </TableCell>
            <TableCell className="text-right">
              <span className="flex flex-col items-end gap-1">
                <Money value={paisa(line.unitPricePaisa)} />
                {belowList(line) ? <Badge tone="warning">Below their price</Badge> : null}
              </span>
            </TableCell>
            <TableCell className="text-right">
              <Money value={paisa(line.lineTotalPaisa)} />
            </TableCell>
          </TableRow>
        ))}
        <TableRow className="border-t-2">
          <TableCell colSpan={COLUMNS_BEFORE_TOTAL + (extra ? 1 : 0)} className="font-semibold">
            Total (VAT included)
          </TableCell>
          <TableCell className="text-right font-semibold">
            <Money value={paisa(totalPaisa)} />
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
  );
}

const CHALLAN_TONES: Readonly<Record<ChallanStatus, "info" | "success" | "neutral">> = {
  issued: "info",
  delivered: "success",
  cancelled: "neutral",
};

export function ChallanStatusBadge({ status }: { status: ChallanStatus }) {
  return <Badge tone={CHALLAN_TONES[status]}>{CHALLAN_STATUS_LABELS[status]}</Badge>;
}

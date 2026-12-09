"use client";

import {
  formatQty,
  milliQty,
  paisa,
  PORTAL_SHEET_MAX_CHARS,
  uuidv7,
  type BusinessPortalItemDto,
  type PortalSheetResultDto,
  type SalesOrderDto,
} from "@supershop/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { FileUp, PackageSearch, Plus, Search, ShoppingCart, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ChangeEvent } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { QtyInput } from "@/components/qty-input";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { AddressSelect } from "@/features/business-sales/doc-ui";
import { defaultAddressId } from "@/features/business-sales/doc-model";
import { errorMessage } from "@/features/settings/common";
import { api } from "@/lib/api";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { fileSizeProblem, textLengthProblem } from "@/lib/file-limits";
import { NO_BRANCH, useBusinessMutation } from "./api";
import {
  addItem,
  estimateTotal,
  mergeSheet,
  placedText,
  priceFor,
  quickLinesBody,
  quickProblems,
  type QuickLine,
} from "./model";
import { BuyerAllowed, PORTAL_ROOT, useBuyerContext } from "./shell";

const RESULTS = 12;
/**
 * The API reads at most PORTAL_SHEET_MAX_CHARS (200,000) characters of a sheet. A character takes
 * at most 3 bytes in the file for each one it counts as, so a file over 1 MB is always too long:
 * refused before reading. A smaller file is measured once read.
 */
const MAX_ORDER_SHEET_BYTES = 1024 * 1024;

/** B2B-03: the buyer finds products at the company's prices, or uploads a sheet, and orders. */
export function QuickOrder() {
  return (
    <>
      <PageHeader
        title="Quick order"
        description="Find products at your company's prices, or upload an order sheet, then place the order."
      />
      <BuyerAllowed allowed={(can) => can.order}>
        <QuickOrderForm />
      </BuyerAllowed>
    </>
  );
}

function QuickOrderForm() {
  const router = useRouter();
  const me = useBuyerContext();
  const place = useBusinessMutation<SalesOrderDto>();
  const [id] = useState(uuidv7);
  const [lines, setLines] = useState<QuickLine[]>([]);
  const [addressId, setAddressId] = useState(defaultAddressId(me.company));
  const [requestedDate, setRequestedDate] = useState("");
  const [customerRef, setCustomerRef] = useState("");
  const [notes, setNotes] = useState("");
  const [tried, setTried] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const problems = quickProblems(lines);
  const shown = (key: string) => (tried ? problems[key] : undefined);

  const submit = () => {
    setTried(true);
    if (Object.keys(problems).length > 0) {
      setFormError("Check the fields marked in red.");
      return;
    }
    setFormError(null);
    place.mutate(
      {
        path: "orders",
        body: {
          id,
          addressId: addressId || null,
          requestedDate: requestedDate || null,
          customerRef: customerRef.trim() || null,
          notes: notes.trim() || null,
          lines: quickLinesBody(lines),
        },
      },
      {
        onSuccess: (order) => {
          toast.success(`Order ${order.number} placed`);
          router.push(`${PORTAL_ROOT}/orders/${order.id}`);
        },
        onError: (error) => setFormError(errorMessage(error)),
      },
    );
  };

  return (
    <form
      className="grid gap-4 lg:grid-cols-[1fr_24rem]"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="flex min-w-0 flex-col gap-4">
        <ProductSearch onAdd={(item) => setLines((current) => addItem(current, item))} />
        <SheetUpload onLines={(sheet) => setLines((current) => mergeSheet(current, sheet))} />
      </div>
      <Card className="h-fit lg:sticky lg:top-4">
        <CardHeader>
          <CardTitle>Your order</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <OrderLines lines={lines} onChange={setLines} problem={shown} />
          <Field id="order-address" label="Deliver to">
            <AddressSelect
              id="order-address"
              company={me.company}
              value={addressId}
              onChange={setAddressId}
            />
          </Field>
          <Field id="order-date" label="Wanted on" hint="Leave empty for any day.">
            <Input
              id="order-date"
              type="date"
              value={requestedDate}
              onChange={(event) => setRequestedDate(event.target.value)}
            />
          </Field>
          <Field id="order-ref" label="Your order number" hint="Your own PO number, if any.">
            <Input
              id="order-ref"
              value={customerRef}
              onChange={(event) => setCustomerRef(event.target.value)}
            />
          </Field>
          <Field id="order-notes" label="Notes for the shop">
            <Textarea
              id="order-notes"
              rows={2}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </Field>
          <FormError message={formError} />
          <p className="text-xs text-muted-foreground">{placedText(me.buyer.role)}</p>
          <Button type="submit" size="lg" disabled={place.isPending}>
            <ShoppingCart aria-hidden />
            {place.isPending ? "Placing the order…" : "Place order"}
          </Button>
        </CardContent>
      </Card>
    </form>
  );
}

function ProductSearch({ onAdd }: { onAdd: (item: BusinessPortalItemDto) => void }) {
  const [q, setQ] = useState("");
  const query = useDebouncedValue(q.trim());
  const results = useQuery({
    queryKey: ["business-portal", "catalog", query],
    queryFn: () =>
      api.get<BusinessPortalItemDto[]>("/business-portal/catalog", {
        ...NO_BRANCH,
        query: { q: query, pageSize: RESULTS },
      }),
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Find products</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            aria-label="Search products"
            placeholder="Name, SKU or barcode"
            className="pl-9"
            value={q}
            onChange={(event) => setQ(event.target.value)}
          />
        </div>
        <ProductResults results={results} onAdd={onAdd} />
      </CardContent>
    </Card>
  );
}

function ProductResults({
  results,
  onAdd,
}: {
  results: ReturnType<typeof useQuery<BusinessPortalItemDto[]>>;
  onAdd: (item: BusinessPortalItemDto) => void;
}) {
  if (results.isPending) return <PageSkeleton rows={3} />;
  if (results.isError)
    return <ErrorState error={results.error} onRetry={() => void results.refetch()} />;
  if (results.data.length === 0)
    return (
      <EmptyState
        icon={PackageSearch}
        title="No products match"
        description="Try another name, or the SKU from your order sheet."
      />
    );
  return (
    <ul className="flex flex-col divide-y rounded-lg border" aria-label="Products">
      {results.data.map((item) => (
        <li key={item.variantId} className="flex flex-wrap items-center gap-3 p-3">
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="font-medium">{item.name}</span>
            <span className="text-xs text-muted-foreground">
              <span className="font-mono">{item.sku}</span>
              {item.breaks.map((entry) => (
                <span key={entry.minQtyMilli}>
                  {" "}
                  · from {formatQty(milliQty(entry.minQtyMilli))} {item.unitCode}{" "}
                  <Money value={paisa(entry.pricePaisa)} />
                </span>
              ))}
            </span>
          </span>
          <span className="flex items-center gap-2">
            {item.inStock ? null : <Badge tone="warning">Out of stock</Badge>}
            <Money value={paisa(item.unitPricePaisa)} />
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={`Add ${item.name}`}
              onClick={() => onAdd(item)}
            >
              <Plus aria-hidden />
              Add
            </Button>
          </span>
        </li>
      ))}
    </ul>
  );
}

function SheetUpload({ onLines }: { onLines: (sheet: PortalSheetResultDto) => void }) {
  const [problems, setProblems] = useState<PortalSheetResultDto["problems"]>([]);
  /** A new key empties the file box, so the same sheet can be uploaded again. */
  const [inputKey, setInputKey] = useState(0);
  const [tooLarge, setTooLarge] = useState<string | null>(null);
  const read = useMutation({
    mutationFn: (csv: string) =>
      api.post<PortalSheetResultDto>("/business-portal/orders/sheet", { csv }, NO_BRANCH),
    onSuccess: (sheet) => {
      setProblems(sheet.problems);
      onLines(sheet);
      toast.success(`${sheet.lines.length} products read from the sheet`);
    },
  });
  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    setInputKey((key) => key + 1);
    // Checked before the sheet is read into the page: a huge file would stall the tab.
    const sizeProblem = fileSizeProblem(file, MAX_ORDER_SHEET_BYTES);
    setTooLarge(sizeProblem);
    if (!file || sizeProblem) return;
    const csv = await file.text();
    const lengthProblem = textLengthProblem(csv, PORTAL_SHEET_MAX_CHARS);
    setTooLarge(lengthProblem);
    if (!lengthProblem) read.mutate(csv);
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Upload an order sheet</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">
          A CSV file with the SKU or barcode and the quantity on each row, for example{" "}
          <code className="font-mono">SOAP-100,24</code>. A header row is skipped.
        </p>
        <Field id="order-sheet" label="Order sheet (CSV)">
          <Input
            key={inputKey}
            id="order-sheet"
            type="file"
            accept=".csv,text/csv"
            disabled={read.isPending}
            onChange={(event) => void upload(event)}
          />
        </Field>
        <FormError message={tooLarge ?? (read.error ? errorMessage(read.error) : null)} />
        {problems.length > 0 ? (
          <Alert tone="warning" title="Some rows were left out">
            <ul className="list-disc pl-4" aria-label="Sheet problems">
              {problems.map((problem) => (
                <li key={problem.row}>
                  Row {problem.row}
                  {problem.code ? ` (${problem.code})` : ""}: {problem.message}
                </li>
              ))}
            </ul>
          </Alert>
        ) : null}
        {read.isPending ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <FileUp className="size-4" aria-hidden />
            Reading the sheet…
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

function OrderLines({
  lines,
  onChange,
  problem,
}: {
  lines: readonly QuickLine[];
  onChange: (lines: QuickLine[]) => void;
  problem: (key: string) => string | undefined;
}) {
  if (lines.length === 0)
    return (
      <div className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">
          Nothing yet: add products from the search or a sheet.
        </p>
        {problem("lines") ? (
          <p className="text-xs font-medium text-destructive-strong">{problem("lines")}</p>
        ) : null}
      </div>
    );
  const set = (variantId: string, qtyMilli: number | null) =>
    onChange(
      lines.map((line) => (line.item.variantId === variantId ? { ...line, qtyMilli } : line)),
    );
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col divide-y rounded-lg border" aria-label="Order lines">
        {lines.map((line) => {
          const error = problem(`line.${line.item.variantId}`);
          return (
            <li key={line.item.variantId} className="flex flex-col gap-2 p-3">
              <div className="flex items-start justify-between gap-2">
                <span className="flex min-w-0 flex-col">
                  <span className="font-medium">{line.item.name}</span>
                  <span className="text-xs text-muted-foreground">
                    <Money value={priceFor(line.item, line.qtyMilli)} /> each
                  </span>
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove ${line.item.name}`}
                  onClick={() =>
                    onChange(lines.filter((entry) => entry.item.variantId !== line.item.variantId))
                  }
                >
                  <Trash2 aria-hidden />
                </Button>
              </div>
              <QtyInput
                aria-label={`Quantity of ${line.item.name}`}
                value={line.qtyMilli === null ? null : milliQty(line.qtyMilli)}
                onChange={(value) => set(line.item.variantId, value)}
                unit={line.item.unitCode}
                allowsFraction
                aria-invalid={error ? true : undefined}
              />
              {error ? (
                <p className="text-xs font-medium text-destructive-strong">{error}</p>
              ) : null}
            </li>
          );
        })}
      </ul>
      <p className="flex justify-between text-sm font-medium">
        <span>About</span>
        <Money value={estimateTotal(lines)} />
      </p>
      <p className="text-xs text-muted-foreground">
        At your company&apos;s prices; the shop confirms the total, with any delivery charge.
      </p>
    </div>
  );
}

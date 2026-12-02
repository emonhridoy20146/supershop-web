"use client";

import {
  correctSerialBodySchema,
  type CatalogSearchResultDto,
  type SerialDetailDto,
  type SerialDto,
  type WarrantySlipDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { ArrowRightLeft, Ban, Barcode, PenLine, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { EntityPicker } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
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
import { searchResultName } from "@/features/inventory/line-items";
import { itemName } from "@/features/inventory/stock-list";
import { errorMessage, useAllBranches } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { searchCatalog } from "@/features/suppliers/api";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { parseSerials, repeatedSerial, SERIAL_EVENT_LABELS, SERIAL_STATUS } from "./model";

export const serialKeys = {
  all: ["serials"] as const,
  list: (query: object) => ["serials", "list", query] as const,
  one: (id: string) => ["serials", "one", id] as const,
  slip: (saleId: string) => ["serials", "slip", saleId] as const,
};

function useSerialMutation<T = unknown>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { path: string; body: unknown }) => api.post<T>(input.path, input.body),
    onSuccess: () =>
      Promise.all(
        [serialKeys.all, ["audit"]].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      ),
  });
}

/** "until 2 Jun 2027" with whether it is still running. */
function WarrantyText({ serial }: { serial: Pick<SerialDto, "warrantyUntil" | "inWarranty"> }) {
  if (!serial.warrantyUntil) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="flex flex-wrap items-center gap-1">
      <span>until {formatDate(serial.warrantyUntil)}</span>
      <Badge tone={serial.inWarranty ? "success" : "neutral"}>
        {serial.inWarranty ? "Running" : "Over"}
      </Badge>
    </span>
  );
}

/** WMS-11: serials of stock already on hand, before tracking began (opening stock). */
function RegisterForm({ onDone }: { onDone: () => void }) {
  const { activeBranch } = useSession();
  const mutation = useSerialMutation<SerialDto[]>();
  const [item, setItem] = useState<CatalogSearchResultDto | null>(null);
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const serials = parseSerials(text);
  const repeated = repeatedSerial(serials);
  const problems: Record<string, string> = {};
  if (!item) problems.item = "Choose the product";
  if (serials.length === 0) problems.serials = "Scan at least one serial";
  else if (repeated) problems.serials = `${repeated} is listed twice`;
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(problems).length > 0 || !item) return;
        mutation.mutate(
          {
            path: "/serials/register",
            body: { variantId: item.variantId, serialNos: serials, note: note.trim() || null },
          },
          {
            onSuccess: (made) => {
              toast.success(`${made.length} serial${made.length === 1 ? "" : "s"} registered`);
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Register serials of stock on hand</DialogTitle>
        <DialogDescription>
          For pieces already in {activeBranch?.name ?? "this branch"} from before serials were
          tracked. No more than the pieces on hand without a serial.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="register-item" className="text-sm font-medium">
          Product
        </label>
        <EntityPicker<CatalogSearchResultDto>
          id="register-item"
          value={item}
          onChange={setItem}
          search={searchCatalog}
          onScan={async (code) => (await searchCatalog(code))[0] ?? null}
          getKey={(entry) => entry.variantId}
          renderOption={(entry) => (
            <span className="flex flex-col">
              <span>{searchResultName(entry)}</span>
              <span className="font-mono text-xs text-muted-foreground">{entry.sku}</span>
            </span>
          )}
          renderValue={(entry) => `${searchResultName(entry)} (${entry.sku})`}
          placeholder="Search or scan the product"
          queryKey={["catalog", "search"]}
          invalid={Boolean(tried && problems.item)}
        />
        {tried && problems.item ? (
          <p className="text-sm text-destructive-strong">{problems.item}</p>
        ) : null}
      </div>
      <Field
        id="register-serials"
        label="Serials / IMEIs"
        required
        hint={`One per piece, scanned one after another (${serials.length} so far).`}
        error={tried ? problems.serials : undefined}
      >
        <Textarea
          id="register-serials"
          rows={6}
          className="font-mono uppercase"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </Field>
      <Field id="register-note" label="Note">
        <Input
          id="register-note"
          value={note}
          maxLength={300}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          Register {serials.length > 0 ? serials.length : ""}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** WMS-11 / CAT-15: every serial-tracked unit — where it is, who bought it, its warranty. */
export function SerialsScreen() {
  const { can, activeBranch } = useSession();
  const router = useRouter();
  const [registering, setRegistering] = useState(false);
  const screen = useListScreen<SerialDto>({
    screen: "inventory.serials",
    path: "/serials",
    queryKey: (query) => serialKeys.list({ ...query, branch: activeBranch?.id ?? null }),
    sort: "-createdAt",
    filters: { status: "", inWarranty: "" },
  });
  const { state, update } = screen;
  const columns: ColumnDef<SerialDto>[] = [
    {
      id: "serialNo",
      header: "Serial / IMEI",
      cell: ({ row }) => (
        <Link
          href={`/inventory/serials/${row.original.id}`}
          className="font-mono font-medium hover:underline"
        >
          {row.original.serialNo}
        </Link>
      ),
      meta: { label: "Serial / IMEI", sortField: "serialNo", csv: (serial) => serial.serialNo },
    },
    {
      id: "product",
      header: "Product",
      cell: ({ row }) => itemName(row.original.variant),
      meta: { label: "Product", csv: (serial) => itemName(serial.variant) },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => {
        const style = SERIAL_STATUS[row.original.status];
        return <StatusBadge status={style.status} label={style.label} />;
      },
      meta: { label: "Status", csv: (serial) => SERIAL_STATUS[serial.status].label },
    },
    {
      id: "branch",
      header: "Branch",
      cell: ({ row }) => row.original.branch.name,
      meta: { label: "Branch", lowPriority: true, csv: (serial) => serial.branch.name },
    },
    {
      id: "sale",
      header: "Sold",
      cell: ({ row }) =>
        row.original.sale ? (
          <span className="flex flex-col">
            <span className="font-mono">{row.original.sale.invoiceNo}</span>
            <span className="text-xs text-muted-foreground">
              {formatDate(row.original.sale.soldOn)}
            </span>
          </span>
        ) : (
          "—"
        ),
      meta: {
        label: "Sold",
        sortField: "soldOn",
        lowPriority: true,
        csv: (serial) => serial.sale?.invoiceNo ?? "",
      },
    },
    {
      id: "warranty",
      header: "Warranty",
      cell: ({ row }) => <WarrantyText serial={row.original} />,
      meta: { label: "Warranty", csv: (serial) => serial.warrantyUntil ?? "" },
    },
  ];
  return (
    <>
      <PageHeader
        title="Inventory"
        description="Every piece of a serial-tracked product — phones, appliances — from receipt to sale, return and warranty."
        primaryAction={
          can("serial.manage") ? (
            <Button onClick={() => setRegistering(true)}>
              <Plus aria-hidden />
              Register serials
            </Button>
          ) : undefined
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(serial) => serial.id}
        onOpen={(serial) => router.push(`/inventory/serials/${serial.id}`)}
        caption="Serials"
        exportName="serials"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Serial, IMEI or product",
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status || "any",
                options: [
                  { value: "any", label: "Any status" },
                  ...Object.entries(SERIAL_STATUS).map(([value, style]) => ({
                    value,
                    label: style.label,
                  })),
                ],
                onChange: (value) => update({ status: value === "any" ? "" : value }),
              },
              {
                key: "inWarranty",
                label: "Warranty",
                value: state.filters.inWarranty || "any",
                options: [
                  { value: "any", label: "Any warranty" },
                  { value: "true", label: "Running" },
                  { value: "false", label: "Over" },
                ],
                onChange: (value) => update({ inWarranty: value === "any" ? "" : value }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(serial) => {
          const style = SERIAL_STATUS[serial.status];
          return (
            <div className="flex flex-col gap-1">
              <div className="flex items-start justify-between gap-2">
                <span className="font-mono font-medium">{serial.serialNo}</span>
                <StatusBadge status={style.status} label={style.label} />
              </div>
              <span className="text-sm">{itemName(serial.variant)}</span>
              <span className="text-sm text-muted-foreground">
                {serial.sale
                  ? `Sold ${formatDate(serial.sale.soldOn)}${serial.warrantyUntil ? ` · warranty until ${formatDate(serial.warrantyUntil)}` : ""}`
                  : serial.branch.name}
              </span>
            </div>
          );
        }}
        empty={
          <EmptyState
            icon={Barcode}
            title="No serials"
            description="Turn on “Sold by serial / IMEI” for a product; its pieces are recorded when received."
          />
        }
      />
      <Dialog open={registering} onOpenChange={setRegistering}>
        <DialogContent>
          {registering ? <RegisterForm onDone={() => setRegistering(false)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function CorrectForm({ serial, onDone }: { serial: SerialDetailDto; onDone: () => void }) {
  const mutation = useSerialMutation<SerialDetailDto>();
  const [serialNo, setSerialNo] = useState(serial.serialNo);
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const check = correctSerialBodySchema.safeParse({ serialNo, reason });
  const problems: Record<string, string> = {};
  if (!check.success)
    for (const issue of check.error.issues) problems[String(issue.path[0])] ??= issue.message;
  if (check.success && check.data.serialNo === serial.serialNo)
    problems.serialNo = "Type the right serial";
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(problems).length > 0 || !check.success) return;
        mutation.mutate(
          { path: `/serials/${serial.id}/correct`, body: check.data },
          {
            onSuccess: () => {
              toast.success("Serial corrected");
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Correct {serial.serialNo}</DialogTitle>
        <DialogDescription>
          For a serial typed wrongly; the old one stays in the history.
        </DialogDescription>
      </DialogHeader>
      <Field
        id="correct-serial"
        label="Right serial"
        required
        error={tried ? problems.serialNo : undefined}
      >
        <Input
          id="correct-serial"
          className="font-mono uppercase"
          value={serialNo}
          onChange={(event) => setSerialNo(event.target.value)}
        />
      </Field>
      <Field id="correct-reason" label="Why" required error={tried ? problems.reason : undefined}>
        <Input
          id="correct-reason"
          value={reason}
          maxLength={300}
          onChange={(event) => setReason(event.target.value)}
        />
      </Field>
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          Correct
        </Button>
      </DialogFooter>
    </form>
  );
}

function MoveForm({ serial, onDone }: { serial: SerialDetailDto; onDone: () => void }) {
  const branches = useAllBranches("active");
  const mutation = useSerialMutation<SerialDetailDto>();
  const [toBranchId, setToBranchId] = useState("");
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const problems: Record<string, string> = {};
  if (!toBranchId) problems.branch = "Choose the branch";
  if (!reason.trim()) problems.reason = "Say why, e.g. the transfer it went with";
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(problems).length > 0) return;
        mutation.mutate(
          { path: `/serials/${serial.id}/move`, body: { toBranchId, reason: reason.trim() } },
          {
            onSuccess: () => {
              toast.success("Serial moved");
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Move {serial.serialNo}</DialogTitle>
        <DialogDescription>
          Transfers do not carry serials yet: record here which branch the piece went to.
        </DialogDescription>
      </DialogHeader>
      <Field
        id="move-branch"
        label="To branch"
        required
        error={tried ? problems.branch : undefined}
      >
        <SelectControl
          id="move-branch"
          value={toBranchId}
          onChange={setToBranchId}
          placeholder="Choose"
          invalid={Boolean(tried && problems.branch)}
          options={(branches.data ?? [])
            .filter((branch) => branch.id !== serial.branch.id)
            .map((branch) => ({ value: branch.id, label: `${branch.code} · ${branch.name}` }))}
        />
      </Field>
      <Field id="move-reason" label="Why" required error={tried ? problems.reason : undefined}>
        <Input
          id="move-reason"
          value={reason}
          maxLength={300}
          onChange={(event) => setReason(event.target.value)}
        />
      </Field>
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          Move
        </Button>
      </DialogFooter>
    </form>
  );
}

/** WMS-11: one unit — where it came from, where it went, and everything that happened to it. */
export function SerialPage({ id }: { id: string }) {
  const { can } = useSession();
  const mutation = useSerialMutation<SerialDetailDto>();
  const serial = useQuery({
    queryKey: serialKeys.one(id),
    queryFn: () => api.get<SerialDetailDto>(`/serials/${encodeURIComponent(id)}`),
  });
  const [dialog, setDialog] = useState<"correct" | "move" | null>(null);
  const [scrapping, setScrapping] = useState(false);
  const crumbs = [{ label: "Serials", href: "/inventory/serials" }];
  if (serial.isPending || serial.isError)
    return (
      <>
        <PageHeader title="Serial" breadcrumbs={crumbs} />
        {serial.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={serial.error} onRetry={() => void serial.refetch()} />
        )}
      </>
    );
  const data = serial.data;
  const style = SERIAL_STATUS[data.status];
  const manage = can("serial.manage");
  return (
    <>
      <DocumentPage
        title={<span className="font-mono">{data.serialNo}</span>}
        breadcrumbs={[...crumbs, { label: data.serialNo }]}
        status={<StatusBadge status={style.status} label={style.label} />}
        facts={[
          { label: "Product", value: `${itemName(data.variant)} (${data.variant.sku})` },
          { label: "Branch", value: data.branch.name },
          ...(data.goodsReceipt
            ? [
                {
                  label: "Received",
                  value: (
                    <Link
                      href={`/purchasing/receipts/${data.goodsReceipt.id}`}
                      className="hover:underline"
                    >
                      {data.goodsReceipt.number ?? "Receipt"} · {data.goodsReceipt.supplierName} ·{" "}
                      {formatDate(data.goodsReceipt.receivedOn)}
                    </Link>
                  ),
                },
              ]
            : []),
          ...(data.sale
            ? [
                {
                  label: "Sold",
                  value: (
                    <Link href={`/sales/${data.sale.id}`} className="hover:underline">
                      {data.sale.invoiceNo} · {formatDate(data.sale.soldOn)}
                    </Link>
                  ),
                },
              ]
            : []),
          {
            label: "Warranty",
            value: data.warrantyMonths ? (
              <span className="inline-flex flex-wrap items-center gap-1">
                {data.warrantyMonths} months
                {data.warrantyUntil ? (
                  <>
                    {" · "}
                    <WarrantyText serial={data} />
                  </>
                ) : null}
              </span>
            ) : (
              "None"
            ),
          },
        ]}
        actions={
          manage
            ? [
                {
                  label: "Correct the serial",
                  icon: PenLine,
                  onSelect: () => setDialog("correct"),
                },
                ...(data.status === "in_stock"
                  ? [
                      {
                        label: "Move to a branch",
                        icon: ArrowRightLeft,
                        onSelect: () => setDialog("move"),
                      },
                    ]
                  : []),
                ...(data.status === "in_stock" || data.status === "returned"
                  ? [
                      {
                        label: "Scrap",
                        icon: Ban,
                        destructive: true,
                        onSelect: () => setScrapping(true),
                      },
                    ]
                  : []),
              ]
            : []
        }
        tabs={[
          {
            value: "history",
            label: `History (${data.history.length})`,
            content: (
              <ol className="flex flex-col divide-y rounded-md border">
                {data.history.map((event, index) => (
                  <li key={`${event.at}-${index}`} className="flex flex-col gap-0.5 p-3 text-sm">
                    <span className="font-medium">{SERIAL_EVENT_LABELS[event.event]}</span>
                    <span className="text-muted-foreground">
                      {formatDateTime(event.at)} · {event.branch.name}
                      {event.by ? ` · ${event.by.name}` : ""}
                    </span>
                    {event.note ? <span>{event.note}</span> : null}
                  </li>
                ))}
              </ol>
            ),
          },
        ]}
      />
      <Dialog open={dialog !== null} onOpenChange={(open) => (open ? null : setDialog(null))}>
        <DialogContent>
          {dialog === "correct" ? (
            <CorrectForm serial={data} onDone={() => setDialog(null)} />
          ) : null}
          {dialog === "move" ? <MoveForm serial={data} onDone={() => setDialog(null)} /> : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={scrapping}
        onOpenChange={setScrapping}
        title={`Scrap ${data.serialNo}?`}
        description="The piece is written off as unusable; the serial cannot be sold again. Say why."
        confirmLabel="Scrap"
        destructive
        requireReason
        pending={mutation.isPending}
        onConfirm={(reason) =>
          mutation.mutate(
            { path: `/serials/${data.id}/scrap`, body: { reason } },
            {
              onSuccess: () => {
                toast.success("Serial scrapped");
                setScrapping(false);
              },
              onError: (failure) => toast.error(errorMessage(failure)),
            },
          )
        }
      />
    </>
  );
}

/** POS-24: the warranty slip of a sale — serial, product and warranty end per piece. */
export function WarrantySlipSheet({ slip }: { slip: WarrantySlipDto }) {
  return (
    <div className="flex flex-col gap-3 text-sm">
      <div>
        <h1 className="text-xl font-semibold">Warranty slip</h1>
        <p>
          {slip.branch.name} · invoice <span className="font-mono">{slip.invoiceNo}</span> · sold{" "}
          {formatDate(slip.soldOn)}
        </p>
        {slip.customer ? (
          <p>
            Customer: {slip.customer.name}
            {slip.customer.phone ? `, ${slip.customer.phone}` : ""}
          </p>
        ) : null}
      </div>
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b text-left">
            <th className="py-1 pr-2">Product</th>
            <th className="py-1 pr-2">Serial / IMEI</th>
            <th className="py-1">Warranty until</th>
          </tr>
        </thead>
        <tbody>
          {slip.lines.map((line) => (
            <tr key={line.serialNo} className="border-b">
              <td className="py-1 pr-2">{itemName(line.variant)}</td>
              <td className="py-1 pr-2 font-mono">{line.serialNo}</td>
              <td className="py-1">
                {line.warrantyUntil
                  ? `${formatDate(line.warrantyUntil)} (${line.warrantyMonths} months)`
                  : "No warranty"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-xs">
        Keep this slip with the invoice. Warranty service needs the serial shown here.
      </p>
      <div className="mt-8 grid grid-cols-2 gap-6 text-center text-xs">
        <div className="border-t pt-1">Sold by</div>
        <div className="border-t pt-1">Customer</div>
      </div>
    </div>
  );
}

/** The sale's warranty slip, when it sold serial-tracked pieces. */
export function useWarrantySlip(saleId: string, enabled = true) {
  return useQuery({
    queryKey: serialKeys.slip(saleId),
    queryFn: () =>
      api.get<WarrantySlipDto>(`/serials/warranty-slips/${encodeURIComponent(saleId)}`),
    enabled,
    retry: false,
  });
}

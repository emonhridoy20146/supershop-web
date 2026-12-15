"use client";

import {
  formatQty,
  milliQty,
  uuidv7,
  type MilliQty,
  type PickLineDto,
  type PickListDto,
  type ShipmentDto,
  type TransferDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  Ban,
  CheckCheck,
  ClipboardList,
  PackageCheck,
  Printer,
  ScanLine,
  Truck,
  UserRound,
  Waves,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { BarcodeSvg } from "@/components/barcode-svg";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
import { PrintRoot } from "@/components/print-root";
import { QtyInput } from "@/components/qty-input";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/misc";
import { useSession } from "@/features/auth/session";
import { useLocations } from "@/features/inventory/api";
import { errorMessage } from "@/features/settings/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api, ApiError } from "@/lib/api";
import { formatDateTime, formatRelative } from "@/lib/format";
import { stockLineText, useWarehouseMutation, useWarehouseStaff, warehouseKeys } from "./api";
import { PICK_LIST_STATUS, pickProgress, staffLabel } from "./distribution";
import { WarehouseNav } from "./nav";
import { WithQuickCreate } from "@/features/quick-create/lazy-button";

const qty = (value: number, unit: string) => `${formatQty(milliQty(value))} ${unit}`;
const isWeighed = (unitCode: string) => unitCode === "kg" || unitCode === "l";
const route = (id: string) => `/warehouse/picking/${id}`;

function Progress({ list }: { list: PickListDto }) {
  const progress = pickProgress(list);
  return (
    <span className="flex items-center gap-2 tabular-nums">
      <span>
        {progress.linesDone} / {progress.lineCount} lines
      </span>
      <Badge tone={progress.shareBp >= 10_000 ? "success" : "neutral"}>
        {Math.floor(progress.shareBp / 100)}%
      </Badge>
    </span>
  );
}

/** WMS-05: pick lists for requested transfers out of this warehouse; two or more make a wave. */
function PlanPicking({ onDone }: { onDone: () => void }) {
  const router = useRouter();
  const { can, me } = useSession();
  const mutation = useWarehouseMutation<PickListDto[]>();
  const transfers = useQuery({
    queryKey: [...warehouseKeys.all, "pickable-transfers"],
    queryFn: async () => {
      const [requested, live] = await Promise.all([
        api.list<TransferDto>("/transfers", {
          query: { direction: "out", status: "requested", pageSize: 100, sort: "createdAt" },
        }),
        api.list<PickListDto>("/pick-lists", { query: { pageSize: 100 } }),
      ]);
      const taken = new Set(
        live.data
          .filter((list) => list.status !== "cancelled" && list.transfer)
          .map((list) => list.transfer?.id),
      );
      return requested.data.filter((transfer) => !taken.has(transfer.id));
    },
  });
  const { activeBranch } = useSession();
  const locations = useLocations(activeBranch?.id ?? null);
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const [locationId, setLocationId] = useState("");
  const [mine, setMine] = useState(true);
  const [pickerId, setPickerId] = useState("");
  const planner = can("wave.manage");
  const pickers = useWarehouseStaff(
    "pickers",
    activeBranch?.id ?? "",
    planner && Boolean(activeBranch),
  );
  const [tried, setTried] = useState(false);
  const wave = chosen.length > 1;
  const problem =
    chosen.length === 0
      ? "Choose at least one transfer"
      : wave && !can("wave.manage")
        ? "Picking several at once (a wave) needs the wave planner's permission"
        : null;
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (problem) return;
        mutation.mutate(
          {
            method: "post",
            path: "/pick-lists",
            body: {
              transferIds: chosen,
              locationId: locationId || null,
              assignedTo: planner ? pickerId || null : mine ? me.user.id : null,
            },
          },
          {
            onSuccess: (lists) => {
              const first = lists[0];
              toast.success(
                lists.length > 1
                  ? `Wave ${first?.waveNo ?? ""} planned: ${lists.length} pick lists`
                  : `Pick list ${first?.number ?? ""} ready`,
              );
              onDone();
              if (lists.length === 1 && first) router.push(route(first.id));
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Plan picking</DialogTitle>
        <DialogDescription>
          Each transfer gets its own pick list, from the bins in walking order and first expiry
          first. Choose several to pick them together as a wave.
        </DialogDescription>
      </DialogHeader>
      {transfers.isPending ? (
        <div className="flex flex-col gap-2" aria-busy>
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : transfers.isError ? (
        <ErrorState error={transfers.error} onRetry={() => void transfers.refetch()} />
      ) : transfers.data.length === 0 ? (
        <p role="status" className="text-sm text-muted-foreground">
          No requested transfer from this branch is waiting to be picked.
        </p>
      ) : (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">Transfers to pick</legend>
          <ul className="flex max-h-72 flex-col divide-y overflow-y-auto rounded-md border">
            {transfers.data.map((transfer) => {
              const checked = chosen.includes(transfer.id);
              return (
                <li key={transfer.id}>
                  <label className="flex cursor-pointer items-start gap-3 p-3 hover:bg-accent">
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(value) =>
                        setChosen((current) =>
                          value === true
                            ? [...current, transfer.id]
                            : current.filter((entry) => entry !== transfer.id),
                        )
                      }
                    />
                    <span className="flex flex-col">
                      <span className="font-mono text-sm font-medium">{transfer.number}</span>
                      <span className="text-sm text-muted-foreground">
                        To {transfer.toBranch.name} · {transfer.lines.length} product
                        {transfer.lines.length === 1 ? "" : "s"} ·{" "}
                        {formatRelative(transfer.requestedAt)}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </fieldset>
      )}
      <Field id="plan-location" label="Pick from" hint="Empty: the branch's main location">
        <WithQuickCreate entity="location" onCreated={(created) => setLocationId(created.id)}>
          <SelectControl
            id="plan-location"
            value={locationId}
            onChange={setLocationId}
            placeholder="Main location"
            noneLabel="Main location"
            options={(locations.data ?? [])
              .filter((location) => location.type !== "quarantine" && location.type !== "damaged")
              .map((location) => ({
                value: location.id,
                label: `${location.code} · ${location.name}`,
              }))}
          />
        </WithQuickCreate>
      </Field>
      {planner ? (
        <Field id="plan-picker" label="Picker" hint="Empty: assign later">
          <SelectControl
            id="plan-picker"
            value={pickerId}
            onChange={setPickerId}
            placeholder={pickers.isPending ? "Loading…" : "Nobody yet"}
            noneLabel="Nobody yet"
            options={(pickers.data ?? []).map((entry) => ({
              value: entry.id,
              label:
                entry.id === me.user.id ? `Me (${entry.name})` : staffLabel(entry, "pick lists"),
            }))}
          />
        </Field>
      ) : (
        <SwitchRow
          id="plan-mine"
          label="I will pick them"
          description="Otherwise a planner assigns a picker later."
          checked={mine}
          onCheckedChange={setMine}
        />
      )}
      <FormError
        message={(tried ? problem : null) ?? (mutation.error ? errorMessage(mutation.error) : null)}
      />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          {wave ? <Waves aria-hidden /> : <ClipboardList aria-hidden />}
          {wave ? `Plan a wave of ${chosen.length}` : "Make the pick list"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** WMS-05: pick lists of the active branch, by status, wave and picker. */
export function PickingScreen() {
  const { can, me, activeBranch } = useSession();
  const router = useRouter();
  const [planning, setPlanning] = useState(false);
  const screen = useListScreen<PickListDto>({
    screen: "warehouse.picking",
    path: "/pick-lists",
    queryKey: (query) => warehouseKeys.pickLists({ ...query, branch: activeBranch?.id ?? null }),
    sort: "-createdAt",
    filters: { status: "", waveNo: "", assignedTo: "" },
  });
  const { state, update } = screen;
  const columns: ColumnDef<PickListDto>[] = [
    {
      id: "number",
      header: "Pick list",
      cell: ({ row }) => (
        <Link href={route(row.original.id)} className="font-mono font-medium hover:underline">
          {row.original.number}
        </Link>
      ),
      meta: { label: "Pick list", sortField: "number", csv: (list) => list.number },
    },
    {
      id: "transfer",
      header: "For",
      cell: ({ row }) =>
        row.original.transfer ? (
          <span className="flex flex-col">
            <span>{row.original.transfer.toBranch.name}</span>
            <span className="font-mono text-xs text-muted-foreground">
              {row.original.transfer.number}
            </span>
          </span>
        ) : (
          "—"
        ),
      meta: { label: "For", csv: (list) => list.transfer?.toBranch.name ?? "" },
    },
    {
      id: "wave",
      header: "Wave",
      cell: ({ row }) => (row.original.waveNo === null ? "—" : `#${row.original.waveNo}`),
      meta: { label: "Wave", lowPriority: true, csv: (list) => list.waveNo ?? "" },
    },
    {
      id: "progress",
      header: "Picked",
      cell: ({ row }) => <Progress list={row.original} />,
      meta: { label: "Picked", csv: (list) => list.pickedMilli / 1000 },
    },
    {
      id: "assigned",
      header: "Picker",
      cell: ({ row }) => row.original.assignedTo?.name ?? "Not assigned",
      meta: { label: "Picker", lowPriority: true, csv: (list) => list.assignedTo?.name ?? "" },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => {
        const style = PICK_LIST_STATUS[row.original.status];
        return <StatusBadge status={style.status} label={style.label} />;
      },
      meta: { label: "Status", csv: (list) => PICK_LIST_STATUS[list.status].label },
    },
  ];
  return (
    <>
      <PageHeader
        title="Warehouse"
        description="Pick lists send pickers through the bins in walking order; a wave picks several transfers in one walk."
        primaryAction={
          can("pick.perform") ? (
            <Button onClick={() => setPlanning(true)}>
              <ClipboardList aria-hidden />
              Plan picking
            </Button>
          ) : undefined
        }
        actions={[
          {
            label: "Pick on a handheld",
            icon: ScanLine,
            onSelect: () => router.push("/m/pick"),
          },
        ]}
      />
      <WarehouseNav />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(list) => list.id}
        onOpen={(list) => router.push(route(list.id))}
        caption="Pick lists"
        exportName="pick-lists"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status || "any",
                options: [
                  { value: "any", label: "Any status" },
                  ...Object.entries(PICK_LIST_STATUS).map(([value, style]) => ({
                    value,
                    label: style.label,
                  })),
                ],
                onChange: (value) => update({ status: value === "any" ? "" : value }),
              },
              {
                key: "assignedTo",
                label: "Picker",
                value: state.filters.assignedTo ? "me" : "any",
                options: [
                  { value: "any", label: "Anyone" },
                  { value: "me", label: "Mine" },
                ],
                onChange: (value) => update({ assignedTo: value === "me" ? me.user.id : "" }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(list) => {
          const style = PICK_LIST_STATUS[list.status];
          return (
            <div className="flex flex-col gap-1">
              <div className="flex items-start justify-between gap-2">
                <span className="font-mono font-medium">
                  {list.number}
                  {list.waveNo === null ? "" : ` · wave #${list.waveNo}`}
                </span>
                <StatusBadge status={style.status} label={style.label} />
              </div>
              <span className="text-sm">For {list.transfer?.toBranch.name ?? "—"}</span>
              <span className="text-sm text-muted-foreground">
                <Progress list={list} />
              </span>
            </div>
          );
        }}
        empty={
          <EmptyState
            icon={ClipboardList}
            title="No pick lists"
            description="Approved replenishments and requested transfers out of this branch are picked from here."
            action={
              can("pick.perform") ? (
                <Button onClick={() => setPlanning(true)}>
                  <ClipboardList aria-hidden />
                  Plan picking
                </Button>
              ) : undefined
            }
          />
        }
      />
      <Dialog open={planning} onOpenChange={setPlanning}>
        <DialogContent>
          {planning ? <PlanPicking onDone={() => setPlanning(false)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

/**
 * WMS-05 scan-confirm from the back office: the bin and the product are typed or scanned, and
 * the count entered (fewer = a short pick).
 */
function PickLineForm({
  list,
  line,
  onDone,
}: {
  list: PickListDto;
  line: PickLineDto;
  onDone: () => void;
}) {
  const mutation = useWarehouseMutation<PickListDto>();
  const [binCode, setBinCode] = useState("");
  const [productCode, setProductCode] = useState("");
  const [picked, setPicked] = useState<MilliQty | null>(
    milliQty(line.pickedMilli ?? line.qtyMilli),
  );
  const [tried, setTried] = useState(false);
  const unit = line.variant.unitCode;
  const problems: Record<string, string> = {};
  if (line.bin && !binCode.trim()) problems.binCode = "Scan the bin label";
  if (!productCode.trim()) problems.productCode = "Scan the product";
  if (picked === null) problems.picked = "Enter how many were picked";
  else if (picked > line.qtyMilli) problems.picked = `At most ${qty(line.qtyMilli, unit)}`;
  const serverField =
    mutation.error instanceof ApiError && mutation.error.rule === "PICK_SCAN_MISMATCH"
      ? mutation.error.fieldErrors[0]
      : undefined;
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(problems).length > 0) return;
        mutation.mutate(
          {
            method: "post",
            path: `/pick-lists/${list.id}/lines/${line.id}/pick`,
            body: {
              pickedMilli: picked,
              ...(line.bin ? { binCode: binCode.trim().toUpperCase() } : {}),
              productCode: productCode.trim(),
            },
          },
          {
            onSuccess: () => {
              toast.success(
                picked !== null && picked < line.qtyMilli
                  ? `Short pick recorded: ${qty(picked, unit)} of ${qty(line.qtyMilli, unit)}`
                  : `Line ${line.lineNo} picked`,
              );
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>
          Line {line.lineNo}: {stockLineText(line)}
        </DialogTitle>
        <DialogDescription>
          Take {qty(line.qtyMilli, unit)}{" "}
          {line.bin ? `from bin ${line.bin.code}` : "from the location's stock outside bins"}.
          Scanning both proves the right goods left the right place.
        </DialogDescription>
      </DialogHeader>
      {line.bin ? (
        <Field
          id="pick-bin"
          label="Bin label"
          required
          error={
            tried
              ? (problems.binCode ??
                (serverField?.path === "binCode" ? serverField.message : undefined))
              : undefined
          }
        >
          <Input
            id="pick-bin"
            value={binCode}
            autoComplete="off"
            className="font-mono uppercase"
            onChange={(event) => setBinCode(event.target.value)}
          />
        </Field>
      ) : null}
      <Field
        id="pick-product"
        label="Product barcode or SKU"
        required
        error={
          tried
            ? (problems.productCode ??
              (serverField?.path === "productCode" ? serverField.message : undefined))
            : undefined
        }
      >
        <Input
          id="pick-product"
          value={productCode}
          autoComplete="off"
          className="font-mono"
          onChange={(event) => setProductCode(event.target.value)}
        />
      </Field>
      <Field
        id="pick-qty"
        label="Picked"
        required
        error={tried ? problems.picked : undefined}
        hint={
          picked !== null && picked < line.qtyMilli
            ? `Short by ${qty(line.qtyMilli - picked, unit)}: the transfer sends what was picked.`
            : undefined
        }
      >
        <QtyInput
          id="pick-qty"
          value={picked}
          onChange={setPicked}
          unit={unit}
          allowsFraction={isWeighed(unit)}
        />
      </Field>
      <FormError message={mutation.error && !serverField ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          <CheckCheck aria-hidden />
          Confirm pick
        </Button>
      </DialogFooter>
    </form>
  );
}

/** WMS-05: who picks this list. */
function AssignForm({ list, onDone }: { list: PickListDto; onDone: () => void }) {
  const { me } = useSession();
  const mutation = useWarehouseMutation<PickListDto>();
  const pickers = useWarehouseStaff("pickers", list.branch.id);
  const [userId, setUserId] = useState("");
  const user = pickers.data?.find((entry) => entry.id === userId) ?? null;
  const assign = (userId: string | null, name: string) =>
    mutation.mutate(
      { method: "post", path: `/pick-lists/${list.id}/assign`, body: { userId } },
      {
        onSuccess: () => {
          toast.success(userId ? `Assigned to ${name}` : "Picker removed");
          onDone();
        },
      },
    );
  return (
    <div className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Assign {list.number}</DialogTitle>
        <DialogDescription>
          Now: {list.assignedTo?.name ?? "nobody"}. The picker sees it under &quot;Mine&quot; on the
          handheld.
        </DialogDescription>
      </DialogHeader>
      <Field id="assign-user" label="Picker">
        <SelectControl
          id="assign-user"
          value={userId}
          onChange={setUserId}
          placeholder={pickers.isPending ? "Loading…" : "Choose a picker"}
          options={(pickers.data ?? []).map((entry) => ({
            value: entry.id,
            label: staffLabel(entry, "pick lists"),
          }))}
        />
      </Field>
      {pickers.data && pickers.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No one at this branch has the picking permission yet.
        </p>
      ) : null}
      {pickers.isError ? (
        <p className="text-sm text-destructive-strong">{errorMessage(pickers.error)}</p>
      ) : null}
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        {list.assignedTo ? (
          <Button type="button" variant="ghost" onClick={() => assign(null, "")}>
            Remove the picker
          </Button>
        ) : null}
        <Button type="button" variant="outline" onClick={() => assign(me.user.id, me.user.name)}>
          <UserRound aria-hidden />
          Assign to me
        </Button>
        {user ? (
          <Button
            type="button"
            disabled={mutation.isPending}
            aria-busy={mutation.isPending}
            onClick={() => assign(user.id, user.name)}
          >
            Assign to {user.name}
          </Button>
        ) : null}
      </DialogFooter>
    </div>
  );
}

/** The printed pick list: lines in walking order with the bin to go to. */
function PickSheet({ list }: { list: PickListDto }) {
  return (
    <div className="flex flex-col gap-4 text-sm">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">Pick list {list.number}</h1>
          <p>
            {list.branch.name} · {list.location.name}
            {list.waveNo === null ? "" : ` · wave #${list.waveNo}`}
          </p>
          <p>
            For {list.transfer?.toBranch.name ?? "—"} ({list.transfer?.number ?? "—"}) · picker:{" "}
            {list.assignedTo?.name ?? "________________"}
          </p>
        </div>
        <BarcodeSvg code={list.number} className="h-12 w-48" />
      </div>
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b text-left">
            <th className="py-1 pr-2">#</th>
            <th className="py-1 pr-2">Bin</th>
            <th className="py-1 pr-2">Product</th>
            <th className="py-1 pr-2 text-right">Pick</th>
            <th className="py-1 text-right">Picked</th>
          </tr>
        </thead>
        <tbody>
          {list.lines.map((line) => (
            <tr key={line.id} className="border-b">
              <td className="py-1 pr-2">{line.lineNo}</td>
              <td className="py-1 pr-2 font-mono">{line.bin?.code ?? "Floor"}</td>
              <td className="py-1 pr-2">
                {stockLineText(line)}
                <br />
                <span className="font-mono text-xs">{line.variant.sku}</span>
              </td>
              <td className="py-1 pr-2 text-right">{qty(line.qtyMilli, line.variant.unitCode)}</td>
              <td className="py-1 text-right">______</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** WMS-05: one pick list — lines to confirm, then complete, pack and ship. */
export function PickListPage({ id }: { id: string }) {
  const { can } = useSession();
  const router = useRouter();
  const mutation = useWarehouseMutation<PickListDto>();
  const shipment = useWarehouseMutation<ShipmentDto>();
  const list = useQuery({
    queryKey: warehouseKeys.pickList(id),
    queryFn: () => api.get<PickListDto>(`/pick-lists/${encodeURIComponent(id)}`),
  });
  const [dialog, setDialog] = useState<
    { kind: "line"; line: PickLineDto } | { kind: "assign" } | null
  >(null);
  const [cancelling, setCancelling] = useState(false);
  const crumbs = [{ label: "Picking", href: "/warehouse/picking" }];
  if (list.isPending || list.isError)
    return (
      <>
        <PageHeader title="Pick list" breadcrumbs={crumbs} />
        {list.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        )}
      </>
    );
  const data = list.data;
  const style = PICK_LIST_STATUS[data.status];
  const workable = data.status === "open" || data.status === "picking";
  const perform = can("pick.perform");
  const allScanned = data.lines.every((line) => line.pickedMilli !== null);
  const step = (path: "complete" | "pack", done: string) =>
    mutation.mutate(
      { method: "post", path: `/pick-lists/${data.id}/${path}` },
      {
        onSuccess: () => toast.success(done),
        onError: (failure) => toast.error(errorMessage(failure)),
      },
    );
  const makeShipment = () => {
    if (!data.transfer) return;
    const shipmentId = uuidv7();
    shipment.mutate(
      {
        method: "post",
        path: "/shipments",
        body: { id: shipmentId, transferId: data.transfer.id },
      },
      {
        onSuccess: (made) => {
          toast.success(`Shipment ${made.number} packed`);
          router.push(`/warehouse/shipments/${made.id}`);
        },
        onError: (failure) => toast.error(errorMessage(failure)),
      },
    );
  };
  const primary =
    workable && perform && allScanned ? (
      <Button
        onClick={() => step("complete", "Pick list complete")}
        disabled={mutation.isPending}
        aria-busy={mutation.isPending}
      >
        <CheckCheck aria-hidden />
        Complete picking
      </Button>
    ) : data.status === "picked" && perform ? (
      <Button
        onClick={() => step("pack", "Packed — ready to ship")}
        disabled={mutation.isPending}
        aria-busy={mutation.isPending}
      >
        <PackageCheck aria-hidden />
        Mark packed
      </Button>
    ) : data.status === "packed" && can("shipment.dispatch") && data.transfer ? (
      <Button onClick={makeShipment} disabled={shipment.isPending} aria-busy={shipment.isPending}>
        <Truck aria-hidden />
        Make the shipment
      </Button>
    ) : undefined;
  return (
    <>
      <DocumentPage
        title={<span className="font-mono">{data.number}</span>}
        breadcrumbs={[...crumbs, { label: data.number }]}
        status={<StatusBadge status={style.status} label={style.label} />}
        facts={[
          ...(data.transfer
            ? [
                { label: "For", value: data.transfer.toBranch.name },
                {
                  label: "Transfer",
                  value: (
                    <Link
                      href={`/inventory/transfers/${data.transfer.id}`}
                      className="font-mono hover:underline"
                    >
                      {data.transfer.number}
                    </Link>
                  ),
                },
              ]
            : []),
          { label: "From", value: data.location.name },
          ...(data.waveNo === null ? [] : [{ label: "Wave", value: `#${data.waveNo}` }]),
          { label: "Picker", value: data.assignedTo?.name ?? "Not assigned" },
          { label: "Picked", value: <Progress list={data} /> },
        ]}
        primaryAction={primary}
        actions={[
          { label: "Print pick list", icon: Printer, onSelect: () => window.print() },
          ...(workable && can("wave.manage")
            ? [
                {
                  label: "Assign picker",
                  icon: UserRound,
                  onSelect: () => setDialog({ kind: "assign" }),
                },
              ]
            : []),
          ...(data.status !== "packed" && data.status !== "cancelled" && can("wave.manage")
            ? [
                {
                  label: "Cancel pick list",
                  icon: Ban,
                  destructive: true,
                  onSelect: () => setCancelling(true),
                },
              ]
            : []),
        ]}
        tabs={[
          {
            value: "lines",
            label: `Lines (${data.lines.length})`,
            content: (
              <ul className="flex flex-col divide-y rounded-md border">
                {data.lines.map((line) => {
                  const unit = line.variant.unitCode;
                  const short = line.pickedMilli !== null && line.pickedMilli < line.qtyMilli;
                  return (
                    <li
                      key={line.id}
                      className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:gap-4"
                    >
                      <span className="w-24 shrink-0 font-mono font-semibold">
                        {line.bin?.code ?? "Floor"}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="font-medium">
                          {line.lineNo}. {stockLineText(line)}
                        </span>
                        <span className="text-sm text-muted-foreground tabular-nums">
                          Pick {qty(line.qtyMilli, unit)}
                          {line.pickedMilli === null
                            ? ""
                            : ` · picked ${qty(line.pickedMilli, unit)}${line.pickedBy ? ` by ${line.pickedBy.name}` : ""}${line.pickedAt ? `, ${formatDateTime(line.pickedAt)}` : ""}`}
                        </span>
                      </span>
                      {line.pickedMilli === null ? null : (
                        <span className="self-start sm:self-center">
                          <StatusBadge
                            status={short ? "rejected" : "completed"}
                            label={short ? "Short" : "Picked"}
                          />
                        </span>
                      )}
                      {workable && perform ? (
                        <Button
                          variant="outline"
                          className="self-start sm:self-center"
                          onClick={() => setDialog({ kind: "line", line })}
                        >
                          <ScanLine aria-hidden />
                          {line.pickedMilli === null ? "Pick" : "Change"}
                          <span className="sr-only"> line {line.lineNo}</span>
                        </Button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            ),
          },
        ]}
        timeline={{ entityType: "pick_list", entityId: data.id }}
      />
      <PrintRoot page="A4" margin="12mm">
        <PickSheet list={data} />
      </PrintRoot>
      <Dialog open={dialog !== null} onOpenChange={(open) => (open ? null : setDialog(null))}>
        <DialogContent>
          {dialog?.kind === "line" ? (
            <PickLineForm list={data} line={dialog.line} onDone={() => setDialog(null)} />
          ) : null}
          {dialog?.kind === "assign" ? (
            <AssignForm list={data} onDone={() => setDialog(null)} />
          ) : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={cancelling}
        onOpenChange={setCancelling}
        title={`Cancel ${data.number}?`}
        description="Units already picked go back as put-away tasks; the transfer can be picked again. Say why."
        confirmLabel="Cancel pick list"
        destructive
        requireReason
        pending={mutation.isPending}
        onConfirm={(reason) =>
          mutation.mutate(
            { method: "post", path: `/pick-lists/${data.id}/cancel`, body: { reason } },
            {
              onSuccess: () => {
                toast.success("Pick list cancelled");
                setCancelling(false);
              },
              onError: (failure) => toast.error(errorMessage(failure)),
            },
          )
        }
      />
    </>
  );
}

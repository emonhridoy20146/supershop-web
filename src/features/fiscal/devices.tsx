"use client";

import {
  FISCAL_DEVICE_MODE_LABELS,
  FISCAL_DEVICE_MODES,
  uuidv7,
  type FiscalDeviceDto,
  type FiscalDeviceMode,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus, ReceiptText, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { describedBy, Field } from "@/components/form/field";
import { PageHeader, type HeaderAction } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Alert } from "@/components/ui/alert";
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
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { formatDateTime } from "@/lib/format";
import { fiscalKeys, useFiscalMutation, useTerminalChoices } from "./api";
import {
  deviceBody,
  deviceProblems,
  deviceWhere,
  emptyDevice,
  FISCAL_DEVICES,
  FISCAL_RECEIPTS,
  MODE_SHORT_LABELS,
  outstanding,
  type DeviceForm,
} from "./fiscal-model";

/** INT-09 (D-187): the branch's fiscal devices — SDC, EFD, PKI signer or the training simulator. */

const MODE_OPTIONS = FISCAL_DEVICE_MODES.map((mode) => ({
  value: mode,
  label: FISCAL_DEVICE_MODE_LABELS[mode],
}));

export function DeviceStatusBadge({
  device,
}: {
  device: Pick<FiscalDeviceDto, "status" | "mode">;
}) {
  if (device.status === "retired") return <Badge tone="neutral">Retired</Badge>;
  return device.mode === "simulator" ? <Badge tone="info">Training only</Badge> : null;
}

function Owed({ device }: { device: FiscalDeviceDto }) {
  const owed = outstanding(device.counts);
  if (owed === 0) return <span className="text-muted-foreground">None</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {device.counts.queued > 0 ? (
        <Badge tone="warning">{device.counts.queued} waiting</Badge>
      ) : null}
      {device.counts.failed > 0 ? (
        <Badge tone="destructive">{device.counts.failed} failed</Badge>
      ) : null}
    </span>
  );
}

const columns: ColumnDef<FiscalDeviceDto>[] = [
  {
    id: "name",
    header: "Device",
    cell: ({ row }) => (
      <span className="flex flex-wrap items-center gap-2">
        {row.original.name}
        <DeviceStatusBadge device={row.original} />
      </span>
    ),
    meta: { label: "Device", sortField: "name", csv: (device) => device.name },
  },
  {
    id: "mode",
    header: "Kind",
    cell: ({ row }) => MODE_SHORT_LABELS[row.original.mode],
    meta: { label: "Kind", csv: (device) => FISCAL_DEVICE_MODE_LABELS[device.mode] },
  },
  {
    id: "serialNo",
    header: "Serial no.",
    cell: ({ row }) => <span className="font-mono">{row.original.serialNo}</span>,
    meta: { label: "Serial no.", csv: (device) => device.serialNo },
  },
  {
    id: "where",
    header: "Where",
    cell: ({ row }) => deviceWhere(row.original),
    meta: { label: "Where", lowPriority: true, csv: (device) => deviceWhere(device) },
  },
  {
    id: "owed",
    header: "Not signed",
    cell: ({ row }) => <Owed device={row.original} />,
    meta: {
      label: "Not signed",
      csv: (device) => String(outstanding(device.counts)),
    },
  },
  {
    id: "lastSeenAt",
    header: "Last seen",
    cell: ({ row }) =>
      row.original.lastSeenAt ? formatDateTime(row.original.lastSeenAt) : "Never",
    meta: {
      label: "Last seen",
      sortField: "lastSeenAt",
      lowPriority: true,
      csv: (device) => device.lastSeenAt ?? "",
    },
  },
];

/** Register a fiscal device at the active branch. */
export function RegisterDeviceDialog({
  open,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved?: (device: FiscalDeviceDto) => void;
}) {
  const { activeBranch } = useSession();
  const branchId = activeBranch?.id ?? null;
  const terminals = useTerminalChoices(branchId);
  const save = useFiscalMutation<FiscalDeviceDto>();
  const [id, setId] = useState(uuidv7);
  const [form, setForm] = useState<DeviceForm>(emptyDevice);
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const set = (patch: Partial<DeviceForm>) => setForm((current) => ({ ...current, ...patch }));
  const close = (next: boolean) => {
    if (!next) {
      setForm(emptyDevice);
      setProblems({});
      setFailure(null);
      setId(uuidv7());
    }
    onOpenChange(next);
  };
  const submit = async () => {
    const found = deviceProblems(form);
    setProblems(found);
    setFailure(null);
    if (Object.keys(found).length > 0) return;
    if (!branchId) {
      setFailure("Choose a branch first.");
      return;
    }
    try {
      const saved = await save.mutateAsync({
        method: "post",
        path: "/fiscal/devices",
        body: deviceBody(form, id, branchId),
      });
      toast.success(`${saved.name} registered`);
      close(false);
      onSaved?.(saved);
    } catch (caught) {
      setFailure(errorMessage(caught));
    }
  };
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-2xl">
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>Register a fiscal device</DialogTitle>
            <DialogDescription>
              {activeBranch
                ? `Every sale, return and void at ${activeBranch.name} is signed by its device from now on.`
                : "Choose a branch first."}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id="device-mode"
              label="Kind of device"
              required
              error={problems.mode}
              className="sm:col-span-2"
            >
              <SelectControl
                id="device-mode"
                value={form.mode}
                onChange={(mode) => set({ mode: mode as FiscalDeviceMode })}
                options={MODE_OPTIONS}
                placeholder="Choose"
                invalid={Boolean(problems.mode)}
              />
            </Field>
            {form.mode === "simulator" ? (
              <Alert tone="warning" title="Training only" className="sm:col-span-2">
                The simulator signs with a test key. NBR does not accept its codes.
              </Alert>
            ) : null}
            {form.mode === "sdc" ? (
              <Field
                id="device-terminal"
                label="Counter"
                required
                error={problems.terminalId}
                hint="A sales data controller is attached to one counter"
                className="sm:col-span-2"
              >
                <SelectControl
                  id="device-terminal"
                  value={form.terminalId}
                  onChange={(terminalId) => set({ terminalId })}
                  options={(terminals.data ?? []).map((terminal) => ({
                    value: terminal.id,
                    label: `${terminal.code} · ${terminal.name}`,
                  }))}
                  placeholder={terminals.isPending ? "Loading…" : "Choose a counter"}
                  invalid={Boolean(problems.terminalId)}
                />
              </Field>
            ) : null}
            <Field id="device-name" label="Name" required error={problems.name}>
              <Input
                {...describedBy("device-name", problems.name)}
                value={form.name}
                onChange={(event) => set({ name: event.target.value })}
                placeholder="e.g. Counter 1 SDC"
              />
            </Field>
            <Field id="device-serial" label="Serial no." required error={problems.serialNo}>
              <Input
                {...describedBy("device-serial", problems.serialNo)}
                value={form.serialNo}
                onChange={(event) => set({ serialNo: event.target.value })}
                autoCapitalize="characters"
              />
            </Field>
            <Field
              id="device-nbr"
              label="NBR registration no."
              hint="Leave empty until NBR issues it"
              className="sm:col-span-2"
            >
              <Input
                {...describedBy("device-nbr")}
                value={form.nbrRegistrationNo}
                onChange={(event) => set({ nbrRegistrationNo: event.target.value })}
              />
            </Field>
            {form.mode === "pki" ? (
              <>
                <Field
                  id="device-key"
                  label="Private key (PEM)"
                  required
                  error={problems.privateKeyPem}
                  hint="Stored encrypted and never shown again"
                  className="sm:col-span-2"
                >
                  <Textarea
                    {...describedBy("device-key", problems.privateKeyPem)}
                    value={form.privateKeyPem}
                    onChange={(event) => set({ privateKeyPem: event.target.value })}
                    className="font-mono text-xs"
                    rows={5}
                    autoComplete="off"
                    spellCheck={false}
                  />
                </Field>
                <Field
                  id="device-cert"
                  label="Certificate (PEM)"
                  error={problems.certificatePem}
                  hint="The certificate NBR issued for the key"
                  className="sm:col-span-2"
                >
                  <Textarea
                    {...describedBy("device-cert", problems.certificatePem)}
                    value={form.certificatePem}
                    onChange={(event) => set({ certificatePem: event.target.value })}
                    className="font-mono text-xs"
                    rows={5}
                    spellCheck={false}
                  />
                </Field>
              </>
            ) : null}
          </div>
          {failure ? (
            <p role="alert" className="text-sm text-destructive-strong">
              {failure}
            </p>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => close(false)} disabled={save.isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending || !branchId}>
              Register device
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function FiscalDevicesList() {
  const router = useRouter();
  const { can } = useSession();
  const [adding, setAdding] = useState(false);
  const screen = useListScreen<FiscalDeviceDto>({
    screen: "vat.fiscal-devices",
    path: "/fiscal/devices",
    queryKey: (query) => [...fiscalKeys.devices, "list", query],
    sort: "name",
    filters: { mode: "", status: "active" },
  });
  const { state, update } = screen;
  const add = (
    <Button onClick={() => setAdding(true)}>
      <Plus aria-hidden />
      Register device
    </Button>
  );
  const actions: HeaderAction[] = can("vat.view")
    ? [
        {
          label: "Fiscal receipts",
          icon: ReceiptText,
          onSelect: () => router.push(FISCAL_RECEIPTS),
        },
      ]
    : [];
  return (
    <>
      <PageHeader
        title="Fiscal devices"
        description="The devices that sign every sale, return and void for NBR, and how many documents each still owes."
        primaryAction={add}
        actions={actions}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(device) => device.id}
        onOpen={(device) => router.push(`${FISCAL_DEVICES}/${device.id}`)}
        caption="Fiscal devices"
        exportName="fiscal-devices"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search name or serial no.",
            }}
            filters={[
              {
                key: "mode",
                label: "Kind",
                value: state.filters.mode ?? "",
                options: [
                  { value: "", label: "Any kind" },
                  ...FISCAL_DEVICE_MODES.map((mode) => ({
                    value: mode,
                    label: MODE_SHORT_LABELS[mode],
                  })),
                ],
                onChange: (mode) => update({ mode }),
              },
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "active",
                options: [
                  { value: "active", label: "In use" },
                  { value: "retired", label: "Retired" },
                  { value: "all", label: "Any status" },
                ],
                onChange: (status) => update({ status }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(device) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{device.name}</span>
              <DeviceStatusBadge device={device} />
            </div>
            <span className="text-sm text-muted-foreground">
              {MODE_SHORT_LABELS[device.mode]} ·{" "}
              <span className="font-mono">{device.serialNo}</span> · {deviceWhere(device)}
            </span>
            <Owed device={device} />
          </div>
        )}
        empty={
          <EmptyState
            icon={ShieldCheck}
            title={screen.filtered ? "No devices match" : "No fiscal devices yet"}
            description={
              screen.filtered
                ? "Try another kind or status, or clear the filters."
                : "Register the branch's SDC, EFD or PKI certificate so every sale is signed for NBR. Sales made before then are not fiscalised."
            }
            action={screen.filtered ? undefined : add}
          />
        }
      />
      {adding ? (
        <RegisterDeviceDialog
          open
          onOpenChange={setAdding}
          onSaved={(device) => router.push(`${FISCAL_DEVICES}/${device.id}`)}
        />
      ) : null}
    </>
  );
}

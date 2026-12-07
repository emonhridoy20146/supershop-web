"use client";

import {
  FISCAL_DEVICE_MODE_LABELS,
  FISCAL_RECEIPT_STATUS_LABELS,
  FISCAL_RECEIPT_STATUSES,
  type FiscalDeviceDto,
} from "@supershop/shared";
import { KeyRound, Pencil, PowerOff, ReceiptText } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { describedBy, Field } from "@/components/form/field";
import { PageHeader, type HeaderAction } from "@/components/page-header";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { formatDateTime } from "@/lib/format";
import { useFiscalDevice, useFiscalMutation } from "./api";
import { DeviceStatusBadge } from "./devices";
import {
  changeBody,
  changeFormOf,
  changeProblems,
  deviceWhere,
  emptyKey,
  FISCAL_DEVICES,
  FISCAL_RECEIPTS,
  keyBody,
  keyProblems,
  type DeviceChangeForm,
  type KeyForm,
} from "./fiscal-model";

/** INT-09 (D-187): one fiscal device — what it owes, its key, and its last error. */

const crumbs = [
  { label: "VAT", href: "/vat" },
  { label: "Fiscal devices", href: FISCAL_DEVICES },
];

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="break-words">{children}</dd>
    </div>
  );
}

function ChangeDialog({
  device,
  open,
  onOpenChange,
}: {
  device: FiscalDeviceDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const save = useFiscalMutation<FiscalDeviceDto>();
  const [form, setForm] = useState<DeviceChangeForm>(() => changeFormOf(device));
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const set = (patch: Partial<DeviceChangeForm>) =>
    setForm((current) => ({ ...current, ...patch }));
  const submit = async () => {
    const found = changeProblems(device, form);
    setProblems(found);
    setFailure(null);
    const body = changeBody(device, form);
    if (Object.keys(found).length > 0 || !body) return;
    try {
      await save.mutateAsync({ method: "patch", path: `/fiscal/devices/${device.id}`, body });
      toast.success(`${body.name ?? device.name} saved`);
      onOpenChange(false);
    } catch (caught) {
      setFailure(errorMessage(caught));
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>Change {device.name}</DialogTitle>
            <DialogDescription>The change and its reason go to the audit log.</DialogDescription>
          </DialogHeader>
          <Field id="change-name" label="Name" required error={problems.name}>
            <Input
              {...describedBy("change-name", problems.name)}
              value={form.name}
              onChange={(event) => set({ name: event.target.value })}
            />
          </Field>
          <Field id="change-nbr" label="NBR registration no." hint="Empty clears it">
            <Input
              {...describedBy("change-nbr")}
              value={form.nbrRegistrationNo}
              onChange={(event) => set({ nbrRegistrationNo: event.target.value })}
            />
          </Field>
          <Field id="change-reason" label="Reason" required error={problems.reason}>
            <Textarea
              {...describedBy("change-reason", problems.reason)}
              value={form.reason}
              onChange={(event) => set({ reason: event.target.value })}
            />
          </Field>
          {failure ? (
            <p role="alert" className="text-sm text-destructive-strong">
              {failure}
            </p>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={save.isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RotateKeyDialog({
  device,
  open,
  onOpenChange,
}: {
  device: FiscalDeviceDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const save = useFiscalMutation<FiscalDeviceDto>();
  const [form, setForm] = useState<KeyForm>(emptyKey);
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const set = (patch: Partial<KeyForm>) => setForm((current) => ({ ...current, ...patch }));
  const submit = async () => {
    const found = keyProblems(form);
    setProblems(found);
    setFailure(null);
    if (Object.keys(found).length > 0) return;
    try {
      await save.mutateAsync({
        method: "post",
        path: `/fiscal/devices/${device.id}/rotate-key`,
        body: keyBody(form),
      });
      toast.success("Signing key replaced");
      onOpenChange(false);
    } catch (caught) {
      setFailure(errorMessage(caught));
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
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
            <DialogTitle>Replace the signing key</DialogTitle>
            <DialogDescription>
              Documents from now on are signed with the new key. Signed documents keep their old
              signature. The old key is not kept.
            </DialogDescription>
          </DialogHeader>
          <Field
            id="rotate-key"
            label="New private key (PEM)"
            required
            error={problems.privateKeyPem}
            hint="Stored encrypted and never shown again"
          >
            <Textarea
              {...describedBy("rotate-key", problems.privateKeyPem)}
              value={form.privateKeyPem}
              onChange={(event) => set({ privateKeyPem: event.target.value })}
              className="font-mono text-xs"
              rows={5}
              autoComplete="off"
              spellCheck={false}
            />
          </Field>
          <Field
            id="rotate-cert"
            label="New certificate (PEM)"
            error={problems.certificatePem}
            hint="The certificate NBR issued for the new key"
          >
            <Textarea
              {...describedBy("rotate-cert", problems.certificatePem)}
              value={form.certificatePem}
              onChange={(event) => set({ certificatePem: event.target.value })}
              className="font-mono text-xs"
              rows={5}
              spellCheck={false}
            />
          </Field>
          <Field id="rotate-reason" label="Reason" required error={problems.reason}>
            <Input
              {...describedBy("rotate-reason", problems.reason)}
              value={form.reason}
              onChange={(event) => set({ reason: event.target.value })}
              placeholder="e.g. Certificate renewed"
            />
          </Field>
          {failure ? (
            <p role="alert" className="text-sm text-destructive-strong">
              {failure}
            </p>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={save.isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              Replace key
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function FiscalDevicePage({ id }: { id: string }) {
  const router = useRouter();
  const { can } = useSession();
  const device = useFiscalDevice(id);
  const retire = useFiscalMutation<FiscalDeviceDto>();
  const [dialog, setDialog] = useState<"change" | "key" | "retire" | null>(null);
  if (!device.data)
    return (
      <>
        <PageHeader title="Fiscal device" breadcrumbs={crumbs} />
        {device.isPending ? (
          <PageSkeleton rows={6} />
        ) : (
          <ErrorState error={device.error} onRetry={() => void device.refetch()} />
        )}
      </>
    );
  const current = device.data;
  const active = current.status === "active";
  const receiptsOf = (status?: string) =>
    `${FISCAL_RECEIPTS}?deviceId=${current.id}${status ? `&status=${status}` : ""}`;
  const actions: HeaderAction[] = [
    ...(can("vat.view")
      ? [{ label: "Its receipts", icon: ReceiptText, onSelect: () => router.push(receiptsOf()) }]
      : []),
    ...(active && current.mode === "pki"
      ? [{ label: "Replace signing key", icon: KeyRound, onSelect: () => setDialog("key") }]
      : []),
    ...(active
      ? [
          {
            label: "Retire",
            icon: PowerOff,
            destructive: true,
            onSelect: () => setDialog("retire"),
          },
        ]
      : []),
  ];
  return (
    <>
      <PageHeader
        title={current.name}
        description={FISCAL_DEVICE_MODE_LABELS[current.mode]}
        breadcrumbs={[...crumbs, { label: current.name }]}
        meta={<DeviceStatusBadge device={current} />}
        primaryAction={
          active ? (
            <Button variant="outline" onClick={() => setDialog("change")}>
              <Pencil aria-hidden />
              Change
            </Button>
          ) : null
        }
        actions={actions}
      />
      <div className="flex flex-col gap-4">
        {current.lastError && active ? (
          <Alert tone="destructive" title="Last error from the device">
            {current.lastError}
          </Alert>
        ) : null}
        {current.mode === "simulator" ? (
          <Alert tone="warning" title="Training simulator">
            Its approval codes are not valid with NBR.
          </Alert>
        ) : null}
        <ul
          aria-label="Documents by fiscal status"
          className="grid grid-cols-1 gap-3 sm:grid-cols-3"
        >
          {FISCAL_RECEIPT_STATUSES.map((status) => (
            <li key={status}>
              <Link
                href={receiptsOf(status)}
                className="flex flex-col gap-1 rounded-lg border bg-card p-4 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <span className="text-sm text-muted-foreground">
                  {FISCAL_RECEIPT_STATUS_LABELS[status]}
                </span>
                <span className="text-2xl font-semibold tabular-nums">
                  {current.counts[status]}
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <Card>
          <CardHeader>
            <CardTitle>Device</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Detail label="Branch">{current.branch.name}</Detail>
              <Detail label="Where">{deviceWhere(current)}</Detail>
              <Detail label="Serial no.">
                <span className="font-mono">{current.serialNo}</span>
              </Detail>
              <Detail label="NBR registration no.">
                {current.nbrRegistrationNo ?? "Not issued yet"}
              </Detail>
              <Detail label="Last seen">
                {current.lastSeenAt ? formatDateTime(current.lastSeenAt) : "Never"}
              </Detail>
              <Detail label="Registered">{formatDateTime(current.createdAt)}</Detail>
              {current.mode === "pki" ? (
                <>
                  <Detail label="Signing key">
                    {current.hasKey ? "Stored, encrypted" : "None"}
                  </Detail>
                  <Detail label="Key replaced">
                    {current.keyRotatedAt ? formatDateTime(current.keyRotatedAt) : "Never"}
                  </Detail>
                </>
              ) : null}
            </dl>
          </CardContent>
        </Card>
        {current.certificatePem ? (
          <Card>
            <CardHeader>
              <CardTitle>Certificate</CardTitle>
            </CardHeader>
            <CardContent>
              <pre
                aria-label="Certificate"
                className="max-h-64 overflow-auto rounded-md bg-muted p-3 font-mono text-xs break-all whitespace-pre-wrap"
              >
                {current.certificatePem}
              </pre>
            </CardContent>
          </Card>
        ) : null}
      </div>
      {dialog === "change" ? (
        <ChangeDialog
          device={current}
          open
          onOpenChange={(open) => setDialog(open ? "change" : null)}
        />
      ) : null}
      {dialog === "key" ? (
        <RotateKeyDialog
          device={current}
          open
          onOpenChange={(open) => setDialog(open ? "key" : null)}
        />
      ) : null}
      <ConfirmDialog
        open={dialog === "retire"}
        onOpenChange={(open) => setDialog(open ? "retire" : null)}
        title={`Retire ${current.name}?`}
        description="Retiring is final. Documents it has not signed stay in the queue; register a new device to take over the branch or counter."
        confirmLabel="Retire device"
        destructive
        requireReason
        pending={retire.isPending}
        onConfirm={(reason) => {
          retire.mutate(
            {
              method: "patch",
              path: `/fiscal/devices/${current.id}`,
              body: { status: "retired", reason },
            },
            {
              onSuccess: () => {
                toast.success(`${current.name} retired`);
                setDialog(null);
              },
              onError: (caught) => toast.error(errorMessage(caught)),
            },
          );
        }}
      />
    </>
  );
}

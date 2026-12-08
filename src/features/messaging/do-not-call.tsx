"use client";

import {
  DO_NOT_CALL_SOURCE_LABELS,
  DO_NOT_CALL_SOURCES,
  formatBdPhone,
  uuidv7,
  type DoNotCallEntryDto,
  type DoNotCallImportResultDto,
  type DoNotCallSource,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { PhoneOff, Plus, Upload } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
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
import { errorMessage, fieldErrorsOf } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { formatDateTime } from "@/lib/format";
import { messagingKeys, useMessagingMutation } from "./api";
import {
  addBody,
  addProblems,
  DO_NOT_CALL_STATUS_LABELS,
  EMPTY_ADD,
  importProblem,
  importSummary,
  pastedPhones,
  type AddForm,
  type DoNotCallStatus,
} from "./do-not-call-model";

/** NTF-06 (D-212): numbers no promotional SMS or WhatsApp message may go to. */

const crumbs = [
  { label: "Settings", href: "/settings" },
  { label: "SMS", href: "/settings/sms" },
];

const SOURCE_OPTIONS = DO_NOT_CALL_SOURCES.map((source) => ({
  value: source,
  label: DO_NOT_CALL_SOURCE_LABELS[source],
}));

const sourceOf = (value: string, fallback: DoNotCallSource): DoNotCallSource =>
  DO_NOT_CALL_SOURCES.find((source) => source === value) ?? fallback;

/** The number as the API gives it: whole for the list's keeper, masked for anyone else. */
function phoneText(phone: string): string {
  return phone.includes("*") ? phone : formatBdPhone(phone);
}

function StatusBadge({ entry }: { entry: DoNotCallEntryDto }) {
  return entry.removedAt ? (
    <Badge tone="neutral">Taken off</Badge>
  ) : (
    <Badge tone="warning">On the list</Badge>
  );
}

function AddDialog({ onClose }: { onClose: () => void }) {
  const mutation = useMessagingMutation<DoNotCallEntryDto>();
  const [id] = useState(uuidv7);
  const [form, setForm] = useState<AddForm>(EMPTY_ADD);
  const [errors, setErrors] = useState<Partial<Record<keyof AddForm, string>>>({});
  const set = (patch: Partial<AddForm>) => setForm((current) => ({ ...current, ...patch }));
  const serverErrors = fieldErrorsOf(mutation.error);
  const submit = () => {
    const problems = addProblems(form);
    setErrors(problems);
    if (Object.keys(problems).length > 0) return;
    mutation.mutate(
      { path: "/do-not-call", body: addBody(id, form) },
      {
        onSuccess: (entry) => {
          toast.success(`${phoneText(entry.phone)} is on the do-not-call list`);
          onClose();
        },
      },
    );
  };
  const phoneError = errors.phone ?? serverErrors.phone;
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>Add a number</DialogTitle>
            <DialogDescription>
              No promotional SMS or WhatsApp message goes to it from now on. Receipts, order updates
              and sign-in codes still do.
            </DialogDescription>
          </DialogHeader>
          <Field id="dnc-phone" label="Mobile number" error={phoneError} required>
            <Input
              id="dnc-phone"
              inputMode="tel"
              autoComplete="off"
              value={form.phone}
              aria-invalid={phoneError ? true : undefined}
              onChange={(event) => set({ phone: event.target.value })}
            />
          </Field>
          <Field id="dnc-source" label="Why it is listed">
            <SelectControl
              id="dnc-source"
              value={form.source}
              onChange={(value) => set({ source: sourceOf(value, form.source) })}
              options={SOURCE_OPTIONS}
              placeholder="Choose"
            />
          </Field>
          <Field id="dnc-reason" label="Note" hint="Optional, e.g. how the customer asked.">
            <Textarea
              id="dnc-reason"
              rows={2}
              value={form.reason}
              onChange={(event) => set({ reason: event.target.value })}
            />
          </Field>
          <FormError
            message={mutation.isError && !serverErrors.phone ? errorMessage(mutation.error) : null}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
              Add to the list
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ImportDialog({ onClose }: { onClose: () => void }) {
  const mutation = useMessagingMutation<DoNotCallImportResultDto>();
  const [text, setText] = useState("");
  const [source, setSource] = useState<DoNotCallSource>("registry");
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const phones = pastedPhones(text);
  const problem = importProblem(phones);
  const result = mutation.data;
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            setTried(true);
            if (problem) return;
            mutation.mutate({
              path: "/do-not-call/import",
              body: { phones, source, reason: reason.trim() || null },
            });
          }}
        >
          <DialogHeader>
            <DialogTitle>Import numbers</DialogTitle>
            <DialogDescription>
              Paste the numbers, one a line or separated by commas, from the national registry or a
              list of customers who asked. Numbers already on the list are left as they are.
            </DialogDescription>
          </DialogHeader>
          {result ? (
            <Alert tone={result.invalid.length > 0 ? "warning" : "success"} title="Imported">
              <span className="flex flex-col gap-2">
                <span>{importSummary(result)}.</span>
                {result.invalid.length > 0 ? (
                  <ul className="flex flex-col gap-0.5" aria-label="Numbers not imported">
                    {result.invalid.map((entry) => (
                      <li key={entry.line} className="font-mono text-xs">
                        Line {entry.line}: {entry.value}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </span>
            </Alert>
          ) : (
            <>
              <Field
                id="dnc-import-phones"
                label="Numbers"
                hint={`${phones.length.toLocaleString("en-US")} read`}
                error={tried ? problem : undefined}
              >
                <Textarea
                  id="dnc-import-phones"
                  rows={8}
                  className="font-mono"
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                />
              </Field>
              <Field id="dnc-import-source" label="Where they come from">
                <SelectControl
                  id="dnc-import-source"
                  value={source}
                  onChange={(value) => setSource(sourceOf(value, source))}
                  options={SOURCE_OPTIONS}
                  placeholder="Choose"
                />
              </Field>
              <Field id="dnc-import-reason" label="Note" hint="Optional, e.g. the registry's date.">
                <Input
                  id="dnc-import-reason"
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              </Field>
              <FormError message={mutation.isError ? errorMessage(mutation.error) : null} />
            </>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {result ? "Done" : "Cancel"}
            </Button>
            {result ? null : (
              <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
                Import
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RemoveDialog({ entry, onClose }: { entry: DoNotCallEntryDto; onClose: () => void }) {
  const mutation = useMessagingMutation<DoNotCallEntryDto>();
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const missing = reason.trim() === "" ? "Say why it comes off the list" : undefined;
  const serverError = fieldErrorsOf(mutation.error).reason;
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            setTried(true);
            if (missing) return;
            mutation.mutate(
              {
                path: `/do-not-call/${encodeURIComponent(entry.id)}/remove`,
                body: { reason: reason.trim() },
              },
              {
                onSuccess: () => {
                  toast.success(`${phoneText(entry.phone)} taken off the do-not-call list`);
                  onClose();
                },
              },
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>Take {phoneText(entry.phone)} off the list</DialogTitle>
            <DialogDescription>
              Promotions may reach it again if the customer has agreed to them. The entry stays in
              the list&apos;s record.
            </DialogDescription>
          </DialogHeader>
          <Field
            id="dnc-remove-reason"
            label="Why"
            error={(tried ? missing : undefined) ?? serverError}
            required
          >
            <Textarea
              id="dnc-remove-reason"
              rows={2}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
          <FormError
            message={mutation.isError && !serverError ? errorMessage(mutation.error) : null}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={mutation.isPending}
              aria-busy={mutation.isPending}
            >
              Take off the list
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function columnsFor(
  manage: boolean,
  onRemove: (entry: DoNotCallEntryDto) => void,
): ColumnDef<DoNotCallEntryDto>[] {
  const base: ColumnDef<DoNotCallEntryDto>[] = [
    {
      id: "phone",
      header: "Number",
      cell: ({ row }) => <span className="font-mono">{phoneText(row.original.phone)}</span>,
      meta: { label: "Number", sortField: "phone", csv: (entry) => entry.phone },
    },
    {
      id: "source",
      header: "Why",
      cell: ({ row }) => DO_NOT_CALL_SOURCE_LABELS[row.original.source],
      meta: { label: "Why", csv: (entry) => DO_NOT_CALL_SOURCE_LABELS[entry.source] },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => <StatusBadge entry={row.original} />,
      meta: { label: "Status", csv: (entry) => (entry.removedAt ? "Taken off" : "On the list") },
    },
    {
      id: "added",
      header: "Added",
      cell: ({ row }) => (
        <span className="flex flex-col">
          <span>{formatDateTime(row.original.addedAt)}</span>
          {row.original.addedBy ? (
            <span className="text-xs text-muted-foreground">{row.original.addedBy.name}</span>
          ) : null}
        </span>
      ),
      meta: { label: "Added", sortField: "addedAt", csv: (entry) => entry.addedAt },
    },
    {
      id: "note",
      header: "Note",
      cell: ({ row }) => row.original.removeReason ?? row.original.reason ?? "—",
      meta: {
        label: "Note",
        lowPriority: true,
        csv: (entry) => entry.removeReason ?? entry.reason ?? "",
      },
    },
  ];
  if (!manage) return base;
  return [
    ...base,
    {
      id: "actions",
      header: "",
      cell: ({ row }) =>
        row.original.removedAt ? null : (
          <Button size="sm" variant="outline" onClick={() => onRemove(row.original)}>
            Take off
            <span className="sr-only"> {phoneText(row.original.phone)}</span>
          </Button>
        ),
      meta: { label: "Actions" },
    },
  ];
}

/** `/settings/sms/do-not-call`: the list, with add, import and take off for its keeper. */
export function DoNotCallList() {
  const { can } = useSession();
  const manage = can("sms.dnc.manage");
  const [dialog, setDialog] = useState<"add" | "import" | null>(null);
  const [removing, setRemoving] = useState<DoNotCallEntryDto | null>(null);
  const screen = useListScreen<DoNotCallEntryDto>({
    screen: "settings.do-not-call",
    path: "/do-not-call",
    queryKey: (query) => [...messagingKeys.all, "do-not-call", query],
    sort: "-addedAt",
    filters: { status: "active", source: "" },
  });
  const { state, update } = screen;
  const columns = columnsFor(manage, setRemoving);
  return (
    <>
      <PageHeader
        title="Do-not-call list"
        description="Numbers that get no promotional SMS or WhatsApp message, whatever consent says. Receipts, order updates and sign-in codes still go."
        breadcrumbs={[...crumbs, { label: "Do-not-call list" }]}
        primaryAction={
          manage ? (
            <Button onClick={() => setDialog("add")}>
              <Plus aria-hidden />
              Add a number
            </Button>
          ) : undefined
        }
        actions={
          manage
            ? [{ label: "Import numbers", icon: Upload, onSelect: () => setDialog("import") }]
            : []
        }
      />
      {manage ? null : (
        <Alert tone="info" title="Numbers are partly hidden" className="mb-4">
          Only someone who keeps the list sees whole numbers and can change it.
        </Alert>
      )}
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(entry) => entry.id}
        caption="Do-not-call list"
        exportName="do-not-call"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search a number",
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "active",
                options: (Object.keys(DO_NOT_CALL_STATUS_LABELS) as DoNotCallStatus[]).map(
                  (status) => ({ value: status, label: DO_NOT_CALL_STATUS_LABELS[status] }),
                ),
                onChange: (status) => update({ status }),
              },
              {
                key: "source",
                label: "Why",
                value: state.filters.source ?? "",
                options: [{ value: "", label: "Any reason" }, ...SOURCE_OPTIONS],
                onChange: (source) => update({ source }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(entry) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{phoneText(entry.phone)}</span>
              <StatusBadge entry={entry} />
            </div>
            <span className="text-sm text-muted-foreground">
              {DO_NOT_CALL_SOURCE_LABELS[entry.source]} · {formatDateTime(entry.addedAt)}
            </span>
            {manage && !entry.removedAt ? (
              <Button
                size="sm"
                variant="outline"
                className="self-start"
                onClick={() => setRemoving(entry)}
              >
                Take off
                <span className="sr-only"> {phoneText(entry.phone)}</span>
              </Button>
            ) : null}
          </div>
        )}
        empty={
          <EmptyState
            icon={PhoneOff}
            title={screen.filtered ? "No numbers match" : "The list is empty"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Add the numbers of customers who asked for no promotions, or import the national registry."
            }
          />
        }
      />
      {dialog === "add" ? <AddDialog onClose={() => setDialog(null)} /> : null}
      {dialog === "import" ? <ImportDialog onClose={() => setDialog(null)} /> : null}
      {removing ? <RemoveDialog entry={removing} onClose={() => setRemoving(null)} /> : null}
    </>
  );
}

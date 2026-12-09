"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  terminalCodeSchema,
  TERMINAL_TYPES,
  textSchema,
  uuidv7,
  type TerminalDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { Ban, MonitorSmartphone, Plus, RotateCcw } from "lucide-react";
import { useState } from "react";
import Link from "next/link";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { applyServerErrors, describedBy, Field, FormError } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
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
import { useSession } from "@/features/auth/session";
import { DESKTOP_COUNTERS_PATH } from "@/features/desktop-sync/paths";
import { ApiError } from "@/lib/api";
import { formatDateTime, formatRelative } from "@/lib/format";
import { queryKeys } from "@/lib/query";
import { useTerminalMutation } from "./api";
import { errorMessage, isStale, STATUS_FILTER_OPTIONS, useAllBranches } from "./common";
import { DetailList } from "./detail-list";
import { SelectControl } from "./form-controls";
import { useListScreen } from "./list-screen";
import { TERMINAL_TYPE_LABELS } from "./terminal-labels";

export { TERMINAL_TYPE_LABELS };

const TYPE_OPTIONS = TERMINAL_TYPES.map((type) => ({
  value: type,
  label: TERMINAL_TYPE_LABELS[type],
}));

function terminalTitle(terminal: TerminalDto): string {
  return `${terminal.branch.code}-${terminal.code} · ${terminal.name}`;
}

function LastSeen({ at }: { at: string | null }) {
  if (!at) return <span className="text-muted-foreground">Never</span>;
  return (
    <time dateTime={at} title={formatDateTime(at)}>
      {formatRelative(at)}
    </time>
  );
}

const createSchema = z.object({
  branchId: z.string().min(1, { error: "Choose a branch" }),
  code: terminalCodeSchema,
  name: textSchema(80),
  type: z.enum(TERMINAL_TYPES),
});
type CreateInput = z.input<typeof createSchema>;
type CreateOutput = z.output<typeof createSchema>;

/** Adds a counter. The id is made here so a retry cannot create it twice (04 §7). */
export function CreateTerminalDialog({
  open,
  onOpenChange,
  branchId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Fixes the branch (the branch page); otherwise the person picks one. */
  branchId?: string;
}) {
  const branches = useAllBranches("active");
  const mutation = useTerminalMutation();
  const [id, setId] = useState(() => uuidv7());
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<CreateInput, unknown, CreateOutput>({
    resolver: zodResolver(createSchema),
    defaultValues: { branchId: branchId ?? "", code: "", name: "", type: "web" },
  });
  const { errors, isSubmitting } = form.formState;

  const close = (next: boolean) => {
    if (!next) {
      form.reset({ branchId: branchId ?? "", code: "", name: "", type: "web" });
      setFormError(null);
      setId(uuidv7());
    }
    onOpenChange(next);
  };

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null);
    try {
      const created = await mutation.mutateAsync({ id, create: { id, ...values } });
      toast.success(`Terminal ${created.branch.code}-${created.code} added`);
      close(false);
    } catch (error) {
      setFormError(applyServerErrors(error, form.setError, ["branchId", "code", "name", "type"]));
    }
  });

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Add terminal</DialogTitle>
            <DialogDescription>
              A terminal is one checkout counter. It gets its own invoice number series, so its code
              cannot change later.
            </DialogDescription>
          </DialogHeader>
          <FormError message={formError} />
          {branchId ? null : (
            <Field id="terminal-branch" label="Branch" required error={errors.branchId?.message}>
              <Controller
                control={form.control}
                name="branchId"
                render={({ field }) => (
                  <SelectControl
                    id="terminal-branch"
                    value={field.value}
                    onChange={field.onChange}
                    placeholder={branches.isPending ? "Loading branches…" : "Choose a branch"}
                    options={(branches.data ?? []).map((branch) => ({
                      value: branch.id,
                      label: `${branch.code} · ${branch.name}`,
                    }))}
                    invalid={Boolean(errors.branchId)}
                    describedById={errors.branchId ? "terminal-branch-error" : undefined}
                  />
                )}
              />
            </Field>
          )}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field
              id="terminal-code"
              label="Code"
              required
              hint="1 to 4 letters or digits, e.g. 01. Printed in invoice numbers."
              error={errors.code?.message}
            >
              <Input
                {...describedBy("terminal-code", errors.code?.message)}
                {...form.register("code")}
                maxLength={4}
                autoCapitalize="characters"
                autoComplete="off"
                className="font-mono uppercase"
              />
            </Field>
            <Field id="terminal-type" label="Type" required error={errors.type?.message}>
              <Controller
                control={form.control}
                name="type"
                render={({ field }) => (
                  <SelectControl
                    id="terminal-type"
                    value={field.value}
                    onChange={field.onChange}
                    placeholder="Choose a type"
                    options={TYPE_OPTIONS}
                  />
                )}
              />
            </Field>
          </div>
          <Field
            id="terminal-name"
            label="Name"
            required
            hint="What staff call it, e.g. Counter 1 or Express lane."
            error={errors.name?.message}
          >
            <Input
              {...describedBy("terminal-name", errors.name?.message)}
              {...form.register("name")}
              maxLength={80}
              autoComplete="off"
            />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => close(false)} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting} aria-busy={isSubmitting}>
              {isSubmitting ? "Adding…" : "Add terminal"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const renameSchema = z.object({ name: textSchema(80) });
type RenameValues = z.input<typeof renameSchema>;

/** One terminal: its facts, rename, and deactivate or reactivate. */
export function TerminalDialog({
  terminal,
  onOpenChange,
  canManage,
}: {
  terminal: TerminalDto | null;
  onOpenChange: (open: boolean) => void;
  canManage: boolean;
}) {
  return (
    <Dialog open={terminal !== null} onOpenChange={onOpenChange}>
      <DialogContent>
        {terminal ? (
          <TerminalDialogBody
            key={`${terminal.id}-${terminal.updatedAt}`}
            terminal={terminal}
            canManage={canManage}
            onClose={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function TerminalDialogBody({
  terminal,
  canManage,
  onClose,
}: {
  terminal: TerminalDto;
  canManage: boolean;
  onClose: () => void;
}) {
  const mutation = useTerminalMutation();
  const [formError, setFormError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  /** The reason given when the API answered that the counter still holds unsent documents. */
  const [forcing, setForcing] = useState<string | null>(null);
  const form = useForm<RenameValues>({
    resolver: zodResolver(renameSchema),
    defaultValues: { name: terminal.name },
  });
  const { errors, isSubmitting, isDirty } = form.formState;
  const deactivating = terminal.isActive;

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null);
    try {
      await mutation.mutateAsync({
        id: terminal.id,
        update: { name: values.name, ifUnmodifiedSince: terminal.updatedAt },
      });
      toast.success("Terminal renamed");
      onClose();
    } catch (error) {
      setFormError(
        isStale(error)
          ? "Someone else changed this terminal. Close this and open it again."
          : applyServerErrors(error, form.setError, ["name"]),
      );
    }
  });

  return (
    <>
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <DialogHeader>
          <DialogTitle>
            <span className="font-mono">
              {terminal.branch.code}-{terminal.code}
            </span>{" "}
            · {terminal.name}
          </DialogTitle>
          <DialogDescription>
            {TERMINAL_TYPE_LABELS[terminal.type]} in {terminal.branch.name}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-2">
          <StatusBadge status={terminal.isActive ? "active" : "inactive"} />
          {terminal.type === "desktop" ? (
            <Badge tone={terminal.registered ? "info" : "neutral"}>
              {terminal.registered ? "Device registered" : "No device registered"}
            </Badge>
          ) : null}
        </div>
        <FormError message={formError} />
        <Field id="terminal-rename" label="Name" required error={errors.name?.message}>
          <Input
            {...describedBy("terminal-rename", errors.name?.message)}
            {...form.register("name")}
            maxLength={80}
            autoComplete="off"
            disabled={!canManage}
          />
        </Field>
        <DetailList
          items={[
            { label: "Last seen", value: <LastSeen at={terminal.lastSeenAt} /> },
            { label: "Last sync", value: <LastSeen at={terminal.lastSyncAt} /> },
            ...(terminal.type === "desktop"
              ? [
                  {
                    label: "Registered",
                    value: terminal.registeredAt ? formatDateTime(terminal.registeredAt) : "—",
                  },
                  { label: "App version", value: terminal.appVersion ?? "—" },
                ]
              : []),
            { label: "Created", value: formatDateTime(terminal.createdAt) },
          ]}
        />
        {canManage ? (
          <DialogFooter className="md:justify-between">
            <Button
              variant="outline"
              onClick={() => setConfirming(true)}
              className={deactivating ? "text-destructive-strong" : undefined}
            >
              {deactivating ? <Ban aria-hidden /> : <RotateCcw aria-hidden />}
              {deactivating ? "Deactivate" : "Reactivate"}
            </Button>
            <Button type="submit" disabled={isSubmitting || !isDirty} aria-busy={isSubmitting}>
              {isSubmitting ? "Saving…" : "Save name"}
            </Button>
          </DialogFooter>
        ) : null}
      </form>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={
          deactivating
            ? `Deactivate ${terminal.branch.code}-${terminal.code}?`
            : `Reactivate ${terminal.branch.code}-${terminal.code}?`
        }
        description={
          deactivating
            ? "Nobody can sell on this counter until it is reactivated, and anyone signed in on it is signed out. Its invoices and number series stay."
            : "The counter can sell again and continues its invoice number series."
        }
        confirmLabel={deactivating ? "Deactivate terminal" : "Reactivate terminal"}
        destructive={deactivating}
        requireReason={deactivating}
        pending={mutation.isPending}
        onConfirm={(reason) =>
          mutation.mutate(
            { id: terminal.id, action: deactivating ? "deactivate" : "activate", reason },
            {
              onSuccess: () => {
                toast.success(deactivating ? "Terminal deactivated" : "Terminal reactivated");
                setConfirming(false);
                onClose();
              },
              onError: (error) => {
                if (error instanceof ApiError && error.rule === "TERMINAL_HAS_UNSENT") {
                  setConfirming(false);
                  setForcing(reason);
                } else {
                  toast.error(errorMessage(error));
                }
              },
            },
          )
        }
      />
      <ConfirmDialog
        open={forcing !== null}
        onOpenChange={(open) => !open && setForcing(null)}
        title={`${terminal.branch.code}-${terminal.code} has unsent documents`}
        description="The counter reported documents it has not sent to the server. Export the unsent bills on the counter first and upload the file on Desktop counters; once deactivated, the counter cannot send them. Deactivate anyway only if they were exported or cannot be recovered."
        confirmLabel="Deactivate anyway"
        destructive
        pending={mutation.isPending}
        onConfirm={() =>
          mutation.mutate(
            { id: terminal.id, action: "deactivate", reason: forcing ?? "", force: true },
            {
              onSuccess: () => {
                toast.success("Terminal deactivated");
                setForcing(null);
                onClose();
              },
              onError: (error) => toast.error(errorMessage(error)),
            },
          )
        }
      >
        <Link href={DESKTOP_COUNTERS_PATH} className="text-sm text-primary hover:underline">
          Open Desktop counters to upload an export
        </Link>
      </ConfirmDialog>
    </>
  );
}

const columns: ColumnDef<TerminalDto>[] = [
  {
    id: "code",
    header: "Code",
    cell: ({ row }) => (
      <span className="font-mono font-medium">
        {row.original.branch.code}-{row.original.code}
      </span>
    ),
    meta: {
      label: "Code",
      sortField: "code",
      csv: (terminal) => `${terminal.branch.code}-${terminal.code}`,
    },
  },
  {
    id: "name",
    header: "Terminal",
    cell: ({ row }) => <span className="font-medium">{row.original.name}</span>,
    meta: { label: "Terminal", sortField: "name", csv: (terminal) => terminal.name },
  },
  {
    id: "branch",
    header: "Branch",
    cell: ({ row }) => row.original.branch.name,
    meta: { label: "Branch", csv: (terminal) => terminal.branch.name },
  },
  {
    id: "type",
    header: "Type",
    cell: ({ row }) => TERMINAL_TYPE_LABELS[row.original.type],
    meta: {
      label: "Type",
      lowPriority: true,
      csv: (terminal) => TERMINAL_TYPE_LABELS[terminal.type],
    },
  },
  {
    id: "lastSeenAt",
    header: "Last seen",
    cell: ({ row }) => <LastSeen at={row.original.lastSeenAt} />,
    meta: {
      label: "Last seen",
      sortField: "lastSeenAt",
      lowPriority: true,
      csv: (terminal) => terminal.lastSeenAt ?? "",
    },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <StatusBadge status={row.original.isActive ? "active" : "inactive"} />,
    meta: { label: "Status", csv: (terminal) => (terminal.isActive ? "Active" : "Inactive") },
  },
];

/** ORG-03: every checkout counter, with filters, saved views, export and bulk (de)activation. */
export function TerminalsList() {
  const { can } = useSession();
  const branches = useAllBranches();
  const mutation = useTerminalMutation();
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const screen = useListScreen<TerminalDto>({
    screen: "settings.terminals",
    path: "/terminals",
    queryKey: queryKeys.terminals,
    sort: "code",
    filters: { status: "active", branchId: "", type: "" },
  });
  const { state, update } = screen;
  const canManage = can("terminal.manage");
  const opened = screen.result.data?.data.find((terminal) => terminal.id === openId) ?? null;

  const addButton = canManage ? (
    <Button onClick={() => setCreating(true)}>
      <Plus aria-hidden />
      Add terminal
    </Button>
  ) : undefined;

  return (
    <>
      <PageHeader
        title="Terminals"
        description="Checkout counters. Each has its own invoice number series."
        breadcrumbs={[{ label: "Settings", href: "/settings" }, { label: "Terminals" }]}
        primaryAction={addButton}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(terminal) => terminal.id}
        onOpen={(terminal) => setOpenId(terminal.id)}
        caption="Terminals"
        exportName="terminals"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search code or name",
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "active",
                options: STATUS_FILTER_OPTIONS,
                onChange: (status) => update({ status }),
              },
              {
                key: "branchId",
                label: "Branch",
                value: state.filters.branchId ?? "",
                options: [
                  { value: "", label: "All branches" },
                  ...(branches.data ?? []).map((branch) => ({
                    value: branch.id,
                    label: `${branch.code} · ${branch.name}`,
                  })),
                ],
                onChange: (branchId) => update({ branchId }),
              },
              {
                key: "type",
                label: "Type",
                value: state.filters.type ?? "",
                options: [{ value: "", label: "All types" }, ...TYPE_OPTIONS],
                onChange: (type) => update({ type }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(terminal) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate font-medium">
                <span className="font-mono">
                  {terminal.branch.code}-{terminal.code}
                </span>{" "}
                · {terminal.name}
              </span>
              <StatusBadge status={terminal.isActive ? "active" : "inactive"} />
            </div>
            <span className="text-sm text-muted-foreground">
              {terminal.branch.name} · {TERMINAL_TYPE_LABELS[terminal.type]}
            </span>
          </div>
        )}
        empty={
          screen.filtered ? (
            <EmptyState
              icon={MonitorSmartphone}
              title="No terminals match"
              description="Try other filters or clear them."
              action={
                <Button variant="outline" onClick={screen.clearFilters}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={MonitorSmartphone}
              title="No terminals yet"
              description="Add a terminal for each checkout counter before selling."
              action={addButton}
            />
          )
        }
        bulkActions={
          canManage
            ? [
                {
                  label: "Deactivate",
                  icon: Ban,
                  destructive: true,
                  requireReason: true,
                  appliesTo: (terminal) => terminal.isActive,
                  describe: terminalTitle,
                  run: (terminal, reason) =>
                    mutation.mutateAsync({ id: terminal.id, action: "deactivate", reason }),
                },
                {
                  label: "Reactivate",
                  icon: RotateCcw,
                  appliesTo: (terminal) => !terminal.isActive,
                  describe: terminalTitle,
                  run: (terminal) => mutation.mutateAsync({ id: terminal.id, action: "activate" }),
                },
              ]
            : undefined
        }
      />
      <CreateTerminalDialog open={creating} onOpenChange={setCreating} />
      <TerminalDialog
        terminal={opened}
        onOpenChange={(open) => !open && setOpenId(null)}
        canManage={canManage}
      />
    </>
  );
}

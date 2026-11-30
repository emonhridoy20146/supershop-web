"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { DOCUMENT_TYPE_LABELS, type NumberSeriesDto, type TerminalDto } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { Hash, MonitorSmartphone, Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { applyServerErrors, describedBy, Field, FormError } from "@/components/form/field";
import { EmptyState, ErrorState } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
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
import { Skeleton } from "@/components/ui/misc";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useSession } from "@/features/auth/session";
import { queryKeys } from "@/lib/query";
import { fetchAllPages, useNumberSeries, useUpdateNumberSeries } from "./api";
import { formatDate } from "@/lib/format";
import { isStale } from "./common";
import { wholeNumber } from "./form-values";
import { CreateTerminalDialog, TERMINAL_TYPE_LABELS, TerminalDialog } from "./terminals";

function TabSkeleton() {
  return (
    <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
    </div>
  );
}

function seriesName(series: NumberSeriesDto): string {
  const label = DOCUMENT_TYPE_LABELS[series.docType];
  return series.terminal ? `${label} · counter ${series.terminal.code}` : label;
}

const seriesSchema = z.object({
  prefix: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{0,6}$/, { error: "Use up to 6 letters or digits" }),
  nextNumber: wholeNumber({ min: 1, max: 9_999_999_999, label: "the next number" }),
  padding: wholeNumber({ min: 4, max: 10, label: "the number of digits" }),
});
type SeriesInput = z.input<typeof seriesSchema>;
type SeriesOutput = z.output<typeof seriesSchema>;

function SeriesDialog({ series, onClose }: { series: NumberSeriesDto; onClose: () => void }) {
  const mutation = useUpdateNumberSeries();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<SeriesInput, unknown, SeriesOutput>({
    resolver: zodResolver(seriesSchema),
    defaultValues: {
      prefix: series.prefix,
      nextNumber: String(series.nextNumber),
      padding: String(series.padding),
    },
  });
  const { errors, isSubmitting, isDirty } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null);
    if (values.nextNumber === null || values.padding === null) {
      if (values.nextNumber === null)
        form.setError("nextNumber", { message: "Enter the next number" });
      if (values.padding === null)
        form.setError("padding", { message: "Enter the number of digits" });
      return;
    }
    if (values.nextNumber < series.nextNumber) {
      form.setError("nextNumber", {
        message: `Numbers are never reused. Use ${series.nextNumber} or higher.`,
      });
      return;
    }
    const changes = {
      ...(values.prefix !== series.prefix ? { prefix: values.prefix } : {}),
      ...(values.nextNumber !== series.nextNumber ? { nextNumber: values.nextNumber } : {}),
      ...(values.padding !== series.padding ? { padding: values.padding } : {}),
    };
    if (Object.keys(changes).length === 0) {
      onClose();
      return;
    }
    try {
      const saved = await mutation.mutateAsync({
        id: series.id,
        ...changes,
        ifUnmodifiedSince: series.updatedAt,
      });
      toast.success(`Saved. The next number is ${saved.preview}`);
      onClose();
    } catch (error) {
      setFormError(
        isStale(error)
          ? "A number was issued or the series was changed meanwhile. Close this and open it again."
          : applyServerErrors(error, form.setError, ["prefix", "nextNumber", "padding"]),
      );
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{seriesName(series)}</DialogTitle>
        <DialogDescription>
          The next document will be numbered{" "}
          <span className="font-mono text-foreground">{series.preview}</span>.
        </DialogDescription>
      </DialogHeader>
      <FormError message={formError} />
      <Alert tone="warning" title="Numbers only move forward">
        Issued numbers keep their old form and are never reused. Skipping ahead leaves a gap that
        VAT auditors may ask about.
      </Alert>
      <Field
        id="series-prefix"
        label="Prefix"
        hint="Up to 6 letters or digits; may be empty."
        error={errors.prefix?.message}
      >
        <Input
          {...describedBy("series-prefix", errors.prefix?.message)}
          {...form.register("prefix")}
          maxLength={6}
          autoComplete="off"
          autoCapitalize="characters"
          className="font-mono uppercase"
        />
      </Field>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field
          id="series-next"
          label={series.fiscalYear ? `Next number in ${series.fiscalYear.label}` : "Next number"}
          required
          hint={`${series.nextNumber} or higher`}
          error={errors.nextNumber?.message}
        >
          <Input
            {...describedBy("series-next", errors.nextNumber?.message)}
            {...form.register("nextNumber")}
            inputMode="numeric"
            autoComplete="off"
            className="text-right font-mono tabular-nums"
          />
        </Field>
        <Field
          id="series-padding"
          label="Digits"
          required
          hint="4 to 10; shorter numbers are filled with zeros."
          error={errors.padding?.message}
        >
          <Input
            {...describedBy("series-padding", errors.padding?.message)}
            {...form.register("padding")}
            inputMode="numeric"
            autoComplete="off"
            className="text-right font-mono tabular-nums"
          />
        </Field>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSubmitting || !isDirty} aria-busy={isSubmitting}>
          {isSubmitting ? "Saving…" : "Save series"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** ORG-08: the document number series of a branch; prefix, next number (forward only), digits. */
export function NumberSeriesTab({ branchId }: { branchId: string }) {
  const { can } = useSession();
  const series = useNumberSeries(branchId);
  const [editingId, setEditingId] = useState<string | null>(null);
  const canManage = can("number_series.manage");

  if (series.isError)
    return <ErrorState error={series.error} onRetry={() => void series.refetch()} />;
  if (series.isPending) return <TabSkeleton />;
  if (series.data.length === 0)
    return (
      <EmptyState
        icon={Hash}
        title="No number series yet"
        description="A series is created the first time a document of its kind is numbered."
      />
    );
  const editing = series.data.find((item) => item.id === editingId) ?? null;
  const fiscalYear = series.data.find((item) => item.fiscalYear)?.fiscalYear ?? null;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        Every document is numbered without gaps. Sales invoices are numbered per counter so counters
        never collide. Numbers start again at 1 each fiscal year and carry its code
        {fiscalYear ? (
          <>
            {" "}
            (now <span className="font-medium text-foreground">{fiscalYear.label}</span>,{" "}
            <span className="font-mono">{fiscalYear.code}</span>, {formatDate(fiscalYear.startsOn)}{" "}
            to {formatDate(fiscalYear.endsOn)})
          </>
        ) : null}
        .
      </p>
      <div className="hidden overflow-x-auto rounded-lg border md:block">
        <Table>
          <caption className="sr-only">Number series</caption>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Document</TableHead>
              <TableHead>Prefix</TableHead>
              <TableHead className="text-right">Next number this year</TableHead>
              <TableHead>Next document</TableHead>
              {canManage ? <TableHead className="text-right">Edit</TableHead> : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {series.data.map((item) => (
              <TableRow key={item.id}>
                <TableCell className="font-medium">{seriesName(item)}</TableCell>
                <TableCell className="font-mono">{item.prefix || "—"}</TableCell>
                <TableCell className="text-right font-mono tabular-nums">
                  {item.nextNumber}
                </TableCell>
                <TableCell className="font-mono">{item.preview}</TableCell>
                {canManage ? (
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => setEditingId(item.id)}
                      aria-label={`Edit ${seriesName(item)}`}
                    >
                      <Pencil aria-hidden />
                    </Button>
                  </TableCell>
                ) : null}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <ul className="flex flex-col gap-2 md:hidden" aria-label="Number series">
        {series.data.map((item) => (
          <li key={item.id} className="flex items-center gap-3 rounded-lg border bg-card p-4">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="font-medium">{seriesName(item)}</span>
              <span className="text-sm text-muted-foreground">
                Next <span className="font-mono text-foreground">{item.preview}</span>
              </span>
            </div>
            {canManage ? (
              <Button
                variant="outline"
                size="icon"
                onClick={() => setEditingId(item.id)}
                aria-label={`Edit ${seriesName(item)}`}
              >
                <Pencil aria-hidden />
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditingId(null)}>
        <DialogContent>
          {editing ? (
            <SeriesDialog
              key={`${editing.id}-${editing.updatedAt}`}
              series={editing}
              onClose={() => setEditingId(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** ORG-03: the counters of one branch, with add, rename and (de)activate. */
export function BranchTerminalsTab({
  branchId,
  branchActive,
}: {
  branchId: string;
  branchActive: boolean;
}) {
  const { can } = useSession();
  const canManage = can("terminal.manage");
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const terminals = useQuery({
    queryKey: queryKeys.terminals({ every: branchId }),
    queryFn: () =>
      fetchAllPages<TerminalDto>("/terminals", { branchId, status: "all", sort: "code" }),
    enabled: can("terminal.view"),
  });

  if (!can("terminal.view"))
    return (
      <p className="text-sm text-muted-foreground">
        You can see this branch’s counters with access to terminals.
      </p>
    );
  if (terminals.isError)
    return <ErrorState error={terminals.error} onRetry={() => void terminals.refetch()} />;
  if (terminals.isPending) return <TabSkeleton />;

  const addButton =
    canManage && branchActive ? (
      <Button variant="outline" onClick={() => setCreating(true)}>
        <Plus aria-hidden />
        Add terminal
      </Button>
    ) : null;
  const opened = terminals.data.find((terminal) => terminal.id === openId) ?? null;

  return (
    <div className="flex flex-col gap-3">
      {terminals.data.length === 0 ? (
        <div className="rounded-lg border">
          <EmptyState
            icon={MonitorSmartphone}
            title="No terminals in this branch"
            description="Add a terminal for each checkout counter before selling here."
            action={addButton}
          />
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              {terminals.data.length} counter{terminals.data.length === 1 ? "" : "s"} in this
              branch.{" "}
              <Link
                href={`/settings/terminals?branchId=${branchId}&status=all`}
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                Open in Terminals
              </Link>
            </p>
            {addButton}
          </div>
          <ul className="flex flex-col gap-2" aria-label="Terminals">
            {terminals.data.map((terminal) => (
              <li key={terminal.id}>
                <button
                  type="button"
                  onClick={() => setOpenId(terminal.id)}
                  className="flex w-full items-center gap-3 rounded-lg border bg-card p-4 text-left transition-colors duration-150 hover:bg-muted/50"
                >
                  <MonitorSmartphone
                    className="hidden size-5 shrink-0 text-muted-foreground sm:block"
                    aria-hidden
                  />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate font-medium">
                      <span className="font-mono">{terminal.code}</span> · {terminal.name}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {TERMINAL_TYPE_LABELS[terminal.type]}
                    </span>
                  </span>
                  <StatusBadge status={terminal.isActive ? "active" : "inactive"} />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <CreateTerminalDialog open={creating} onOpenChange={setCreating} branchId={branchId} />
      <TerminalDialog
        terminal={opened}
        onOpenChange={(open) => !open && setOpenId(null)}
        canManage={canManage}
      />
    </div>
  );
}

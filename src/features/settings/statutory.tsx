"use client";

import {
  businessDateOf,
  formatBDT,
  formatPercentBp,
  paisa,
  parsePercentBp,
  STATUTORY_GROUP_LABELS,
  STATUTORY_GROUPS,
  type Paisa,
  type StatutoryEntryDto,
  type StatutoryKind,
  type StatutoryParameterDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, History, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/form/field";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useSession } from "@/features/auth/session";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { errorMessage } from "./common";

const KEY = ["statutory-parameters"] as const;

/** A value as people read it: "15%", "৳30,00,000.00", "15 days", "day 15", "3 months". */
export function statutoryText(kind: StatutoryKind, value: number): string {
  switch (kind) {
    case "rate_bp":
      return `${formatPercentBp(value)}%`;
    case "paisa":
      return formatBDT(paisa(value));
    case "days":
      return `${value} day${value === 1 ? "" : "s"}`;
    case "months":
      return `${value} month${value === 1 ? "" : "s"}`;
    case "day_of_month":
      return `Day ${value} of the month`;
    default:
      return value.toLocaleString("en-US");
  }
}

/** Reads what was typed for a kind; null when it is not a valid value. */
export function parseStatutoryInput(kind: StatutoryKind, text: string): number | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (kind === "rate_bp") {
    try {
      return parsePercentBp(trimmed.replace(/%$/, ""));
    } catch {
      return null;
    }
  }
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  if (kind === "day_of_month" && (value < 1 || value > 28)) return null;
  return value;
}

function AddChange({
  parameter,
  onDone,
}: {
  parameter: StatutoryParameterDto;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const today = businessDateOf(new Date());
  const [from, setFrom] = useState(today);
  const [text, setText] = useState("");
  const [money, setMoney] = useState<Paisa | null>(null);
  const [source, setSource] = useState("");
  const [error, setError] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: (body: unknown) => api.post<unknown>("/statutory-parameters", body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
  const submit = () => {
    const value = parameter.kind === "paisa" ? money : parseStatutoryInput(parameter.kind, text);
    if (value === null) return setError("Enter the new value");
    if (!from) return setError("Choose the date it takes effect");
    if (!source.trim()) return setError("Name the gazette, SRO or circular");
    setError(null);
    mutation.mutate(
      { key: parameter.key, effectiveFrom: from, value, source: source.trim() },
      {
        onSuccess: () => {
          toast.success(
            `${parameter.label}: ${statutoryText(parameter.kind, value)} from ${formatDate(from)}`,
          );
          onDone();
        },
        onError: (failure) => setError(errorMessage(failure)),
      },
    );
  };
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <DialogHeader>
        <DialogTitle>Change {parameter.label.toLowerCase()}</DialogTitle>
        <DialogDescription>
          Now {statutoryText(parameter.kind, parameter.value)}. The new value applies from its date;
          documents dated before keep the old one. A change cannot go back into a closed period.
        </DialogDescription>
      </DialogHeader>
      <FormError message={error} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="statutory-value" label="New value" required>
          {parameter.kind === "paisa" ? (
            <MoneyInput id="statutory-value" value={money} onChange={setMoney} />
          ) : (
            <Input
              id="statutory-value"
              inputMode="decimal"
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder={parameter.kind === "rate_bp" ? "e.g. 7.5" : "e.g. 15"}
            />
          )}
        </Field>
        <Field id="statutory-from" label="Takes effect" required>
          <Input
            id="statutory-from"
            type="date"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
          />
        </Field>
      </div>
      <Field
        id="statutory-source"
        label="Source"
        required
        hint="The gazette, SRO or circular number"
      >
        <Input
          id="statutory-source"
          maxLength={200}
          value={source}
          onChange={(event) => setSource(event.target.value)}
          placeholder="e.g. SRO 120-Ain/2026"
        />
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={mutation.isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          {mutation.isPending ? "Saving…" : "Save change"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function HistoryView({ parameter }: { parameter: StatutoryParameterDto }) {
  const { can } = useSession();
  const queryClient = useQueryClient();
  const today = businessDateOf(new Date());
  const remove = useMutation({
    mutationFn: (entry: StatutoryEntryDto) =>
      api.delete<unknown>(`/statutory-parameters/values/${entry.id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
  const rows = [...parameter.history].sort((a, b) =>
    b.effectiveFrom.localeCompare(a.effectiveFrom),
  );
  return (
    <div className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{parameter.label}: history</DialogTitle>
        <DialogDescription>
          Every value entered, newest first. Before the first one the built-in{" "}
          {statutoryText(parameter.kind, parameter.defaultValue)} applies.
        </DialogDescription>
      </DialogHeader>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No change entered; the built-in value applies.
        </p>
      ) : (
        <div className="max-h-[55dvh] overflow-auto rounded-md border">
          <Table>
            <caption className="sr-only">History of {parameter.label}</caption>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>From</TableHead>
                <TableHead className="text-right">Value</TableHead>
                <TableHead>Source</TableHead>
                <TableHead className="w-12">
                  <span className="sr-only">Remove</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((entry) => (
                <TableRow key={entry.id}>
                  <TableCell className="whitespace-nowrap">
                    {formatDate(entry.effectiveFrom)}
                    {entry.effectiveFrom > today ? (
                      <Badge tone="info" className="ml-1">
                        Upcoming
                      </Badge>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    {statutoryText(parameter.kind, entry.value)}
                  </TableCell>
                  <TableCell className="text-sm">
                    {entry.source}
                    <span className="block text-xs text-muted-foreground">
                      {entry.createdBy?.name ?? "—"} · {formatDateTime(entry.createdAt)}
                    </span>
                  </TableCell>
                  <TableCell>
                    {entry.effectiveFrom > today && can("settings.update") ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove the change from ${formatDate(entry.effectiveFrom)}`}
                        disabled={remove.isPending}
                        onClick={() =>
                          remove.mutate(entry, {
                            onSuccess: () => toast.success("Upcoming change removed"),
                            onError: (failure) => toast.error(errorMessage(failure)),
                          })
                        }
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

/** ORG-14: the rates, thresholds, calendar and labour values the law sets, by effective date. */
export function StatutoryParameters() {
  const { can } = useSession();
  const parameters = useQuery({
    queryKey: KEY,
    queryFn: () => api.get<StatutoryParameterDto[]>("/statutory-parameters"),
  });
  const [target, setTarget] = useState<{
    parameter: StatutoryParameterDto;
    view: "add" | "history";
  } | null>(null);
  const [open, setOpen] = useState(false);
  const show = (parameter: StatutoryParameterDto, view: "add" | "history") => {
    setTarget({ parameter, view });
    setOpen(true);
  };
  const manage = can("settings.update");
  return (
    <>
      <PageHeader
        title="Statutory values"
        breadcrumbs={[{ label: "Settings", href: "/settings" }, { label: "Statutory values" }]}
        description="VAT, VDS and TDS rates, thresholds, the return calendar and labour-law values. When the government changes one, enter the new value with the date it takes effect and its source."
      />
      <div className="flex flex-col gap-4">
        <Alert tone="info" title="Check with your VAT consultant">
          The built-in values are the ones known when the system was set up. Confirm them, and enter
          every later change from the gazette or SRO.
        </Alert>
        {parameters.isPending ? (
          <PageSkeleton />
        ) : parameters.isError ? (
          <ErrorState error={parameters.error} onRetry={() => void parameters.refetch()} />
        ) : (
          STATUTORY_GROUPS.map((group) => {
            const rows = parameters.data.filter((parameter) => parameter.group === group);
            if (rows.length === 0) return null;
            return (
              <Card key={group}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">{STATUTORY_GROUP_LABELS[group]}</CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  <ul className="divide-y">
                    {rows.map((parameter) => (
                      <li
                        key={parameter.key}
                        className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4 sm:px-6"
                      >
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="font-medium">{parameter.label}</span>
                          <span className="text-sm text-muted-foreground">
                            {parameter.description}
                          </span>
                          {parameter.upcoming ? (
                            <span className="flex flex-wrap items-center gap-1.5 text-xs">
                              <CalendarClock className="size-3.5 text-info-strong" aria-hidden />
                              Changes to{" "}
                              <strong>
                                {statutoryText(parameter.kind, parameter.upcoming.value)}
                              </strong>{" "}
                              on {formatDate(parameter.upcoming.effectiveFrom)}
                            </span>
                          ) : null}
                        </span>
                        <span className="flex flex-col sm:items-end">
                          <span className="font-semibold tabular-nums">
                            {statutoryText(parameter.kind, parameter.value)}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {parameter.effectiveFrom
                              ? `since ${formatDate(parameter.effectiveFrom)}`
                              : "built-in value"}
                          </span>
                        </span>
                        <span className="flex gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`History of ${parameter.label}`}
                            onClick={() => show(parameter, "history")}
                          >
                            <History aria-hidden />
                          </Button>
                          {manage ? (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => show(parameter, "add")}
                            >
                              <Plus aria-hidden />
                              Change
                              <span className="sr-only"> {parameter.label}</span>
                            </Button>
                          ) : null}
                        </span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            );
          })
        )}
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="md:max-w-xl">
          {target ? (
            target.view === "add" ? (
              <AddChange
                key={`${target.parameter.key}:add`}
                parameter={target.parameter}
                onDone={() => setOpen(false)}
              />
            ) : (
              <HistoryView
                parameter={
                  parameters.data?.find((entry) => entry.key === target.parameter.key) ??
                  target.parameter
                }
              />
            )
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

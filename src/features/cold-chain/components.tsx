"use client";

import {
  formatTemperature,
  uuidv7,
  type ColdDispatchCondition,
  type ColdUnitDto,
  type FileDto,
  type OrderColdCheckDto,
  type TemperatureLogDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Snowflake, Thermometer } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { describedBy, Field, FormError } from "@/components/form/field";
import { ErrorState, PageSkeleton } from "@/components/states";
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
import { ScansField } from "@/features/compliance/registers-parts";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { api, ApiError } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { parseTemperature, rangeText, UNIT_STATE } from "./model";

export const coldKeys = {
  all: ["cold-chain"] as const,
  list: (kind: string, query: object) => ["cold-chain", kind, query] as const,
  one: (kind: string, id: string) => ["cold-chain", kind, "one", id] as const,
};

/** Every cold-chain write refreshes the module, orders and the audit trail. */
export function useColdMutation<T = unknown>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { method: "post" | "patch"; path: string; body: unknown }) =>
      api[input.method]<T>(input.path, input.body),
    onSuccess: () =>
      Promise.all(
        [coldKeys.all, ["orders"], ["audit"], ["notifications"]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

export function UnitStateBadge({ state }: { state: ColdUnitDto["state"] }) {
  const shown = UNIT_STATE[state];
  return <Badge tone={shown.tone}>{shown.label}</Badge>;
}

/** A temperature typed in °C, checked as it is typed; `onChange` gets tenths or null. */
export function TemperatureField({
  id,
  label,
  hint,
  required,
  error,
  text,
  onText,
}: {
  id: string;
  label: string;
  hint?: string;
  required?: boolean;
  error?: string;
  text: string;
  onText: (text: string) => void;
}) {
  return (
    <Field id={id} label={label} hint={hint} required={required} error={error}>
      <div className="relative">
        <Input
          {...describedBy(id, error)}
          value={text}
          inputMode="decimal"
          autoComplete="off"
          className="pr-10 tabular-nums"
          onChange={(event) => onText(event.target.value)}
        />
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground"
        >
          °C
        </span>
      </div>
    </Field>
  );
}

/** CLD-01: log a reading by hand (thermometer or the unit's own display). */
export function LogReadingForm({ unit, onDone }: { unit: ColdUnitDto; onDone: () => void }) {
  const mutation = useColdMutation<TemperatureLogDto>();
  const [id] = useState(uuidv7);
  const [text, setText] = useState("");
  const [files, setFiles] = useState<FileDto[]>([]);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const parsed = text.trim() === "" ? null : parseTemperature(text);
  const outside =
    parsed && "deci" in parsed
      ? parsed.deci > unit.maxTempDeci || parsed.deci < unit.minTempDeci
      : false;
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!parsed) return setError("Enter the temperature");
        if ("error" in parsed) return setError(parsed.error);
        setProblem(null);
        mutation.mutate(
          {
            method: "post",
            path: "/cold-chain/readings",
            body: {
              id,
              unitId: unit.id,
              temperatureDeci: parsed.deci,
              fileIds: files.map((file) => file.id),
              note: note.trim() || null,
            },
          },
          {
            onSuccess: (reading) => {
              if (reading.breach)
                toast.error(
                  `${formatTemperature(reading.temperatureDeci)} is out of range: a deviation was opened`,
                );
              else toast.success(`${formatTemperature(reading.temperatureDeci)} logged`);
              onDone();
            },
            onError: (failure) => setProblem(errorMessage(failure)),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>
          Log a reading · {unit.code} {unit.name}
        </DialogTitle>
        <DialogDescription>
          Safe range {rangeText(unit.minTempDeci, unit.maxTempDeci)}. A reading outside it opens a
          deviation at once.
        </DialogDescription>
      </DialogHeader>
      <TemperatureField
        id="reading-temperature"
        label="Temperature"
        required
        hint="E.g. 3.5 or -18"
        error={error ?? undefined}
        text={text}
        onText={(value) => {
          setText(value);
          setError(null);
        }}
      />
      {outside ? (
        <p className="rounded-md border border-destructive/40 bg-destructive-soft p-3 text-sm">
          Outside the safe range. Check the door and the setting, move sensitive stock if needed,
          and log again once it is back in range.
        </p>
      ) : null}
      <Field id="reading-note" label="Note" hint="Optional">
        <Textarea
          id="reading-note"
          value={note}
          maxLength={500}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <ScansField files={files} onChange={setFiles} />
      {problem ? <FormError message={problem} /> : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          <Thermometer aria-hidden />
          Log reading
        </Button>
      </DialogFooter>
    </form>
  );
}

const CONDITION_LABELS: Readonly<Record<ColdDispatchCondition, string>> = {
  chilled: "Chilled",
  frozen: "Frozen",
};

export function useOrderColdCheck(orderId: string, enabled = true) {
  return useQuery({
    queryKey: coldKeys.one("order-check", orderId),
    queryFn: () => api.get<OrderColdCheckDto>(`/cold-chain/orders/${orderId}`),
    enabled,
  });
}

/** True when a dispatch was refused for want of a cool-box check (CLD-03). */
export function isColdCheckRefusal(failure: unknown): boolean {
  return failure instanceof ApiError && failure.rule === "COLD_CHECK_REQUIRED";
}

/**
 * CLD-03: on an order with chilled or frozen goods, each cool box is checked before it leaves;
 * shows what is needed and what was checked, and records a check.
 */
export function ColdCheckPanel({
  orderId,
  branchId,
  open,
  onOpenChange,
}: {
  orderId: string;
  branchId: string;
  /** Opens the check form from outside (a refused dispatch). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const { canAny } = useSession();
  const [ownOpen, setOwnOpen] = useState(false);
  const formOpen = open ?? ownOpen;
  const setFormOpen = onOpenChange ?? setOwnOpen;
  const check = useOrderColdCheck(orderId);
  if (check.isPending) return <PageSkeleton rows={1} />;
  if (check.isError) return <ErrorState error={check.error} onRetry={() => void check.refetch()} />;
  const data = check.data;
  if (data.conditions.length === 0) return null;
  const canRecord = canAny("cold_chain.log", "order.assign", "order.deliver");
  return (
    <section
      className="flex flex-col gap-3 rounded-lg border bg-card p-4"
      aria-labelledby={`cold-${orderId}-title`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`cold-${orderId}-title`} className="flex items-center gap-2 font-semibold">
          <Snowflake aria-hidden className="size-4" />
          Cool-box check
        </h2>
        {data.ready ? (
          <Badge tone="success">Ready to go</Badge>
        ) : (
          <Badge tone={data.required ? "warning" : "info"}>
            {data.required ? "Check before it leaves" : "Check recommended"}
          </Badge>
        )}
      </div>
      <ul className="flex flex-col gap-2 text-sm" aria-label="Cold goods on this order">
        {data.conditions.map((entry) => (
          <li key={entry.condition} className="flex flex-col gap-0.5">
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{CONDITION_LABELS[entry.condition]}</span>
              <span className="text-muted-foreground">
                box at {rangeText(entry.minTempDeci, entry.maxTempDeci)}
              </span>
              {entry.validCheckId ? (
                <Badge tone="success">
                  <CheckCircle2 aria-hidden className="size-3" />
                  Checked
                </Badge>
              ) : (
                <Badge tone="warning">Not checked</Badge>
              )}
            </span>
            <span className="text-muted-foreground">
              {entry.items.map((item) => item.name).join(", ")}
            </span>
          </li>
        ))}
      </ul>
      {data.checks.length > 0 ? (
        <ul className="flex flex-col gap-1 text-sm" aria-label="Checks made">
          {data.checks.map((entry) => (
            <li key={entry.id} className="flex flex-wrap items-center gap-2">
              <Badge tone={entry.passed ? "success" : "destructive"}>
                {entry.passed ? "Passed" : "Failed"}
              </Badge>
              <span>
                {CONDITION_LABELS[entry.condition]} · {formatTemperature(entry.temperatureDeci)}
                {entry.unit ? ` · ${entry.unit.code}` : ""}
                {entry.coolantPacks !== null ? ` · ${entry.coolantPacks} ice packs` : ""}
              </span>
              <span className="text-muted-foreground">
                {formatDateTime(entry.checkedAt)}
                {entry.checkedBy ? ` · ${entry.checkedBy.name}` : ""}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="text-xs text-muted-foreground">
        A passed check counts for {data.maxAgeMinutes} minutes.
      </p>
      {canRecord && !data.ready ? (
        <Button variant="outline" className="self-start" onClick={() => setFormOpen(true)}>
          <Thermometer aria-hidden />
          Record a check
        </Button>
      ) : null}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent>
          {formOpen ? (
            <DispatchCheckForm
              orderId={orderId}
              branchId={branchId}
              check={data}
              onDone={() => setFormOpen(false)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}

function DispatchCheckForm({
  orderId,
  branchId,
  check,
  onDone,
}: {
  orderId: string;
  branchId: string;
  check: OrderColdCheckDto;
  onDone: () => void;
}) {
  const mutation = useColdMutation<{ passed: boolean }>();
  const [id] = useState(uuidv7);
  const pending = check.conditions.filter((entry) => !entry.validCheckId);
  const [condition, setCondition] = useState<ColdDispatchCondition | "">(
    pending[0]?.condition ?? check.conditions[0]?.condition ?? "",
  );
  const [unitId, setUnitId] = useState("");
  const [text, setText] = useState("");
  const [packs, setPacks] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const boxes = useQuery({
    queryKey: coldKeys.list("units", { branchId, kind: "cool_box" }),
    queryFn: () =>
      api.list<ColdUnitDto>("/cold-chain/units", {
        query: { branchId, kind: "cool_box", pageSize: 100 },
      }),
  });
  const range = check.conditions.find((entry) => entry.condition === condition);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const problems: Record<string, string> = {};
        if (!condition) problems.condition = "Choose what the box carries";
        const parsed = parseTemperature(text);
        if (!text.trim()) problems.temperature = "Enter the temperature inside the box";
        else if ("error" in parsed) problems.temperature = parsed.error;
        if (packs.trim() && !/^\d{1,2}$/.test(packs.trim())) problems.packs = "A whole number";
        if (Object.keys(problems).length > 0 || "error" in parsed) return setErrors(problems);
        setErrors({});
        mutation.mutate(
          {
            method: "post",
            path: "/cold-chain/dispatch-checks",
            body: {
              id,
              orderId,
              condition,
              unitId: unitId || null,
              temperatureDeci: parsed.deci,
              coolantPacks: packs.trim() ? Number(packs) : null,
              note: note.trim() || null,
            },
          },
          {
            onSuccess: (result) => {
              if (result.passed) toast.success("Cool box checked: it can go");
              else toast.error("The box is not cold enough: re-pack it and check again");
              onDone();
            },
            onError: (failure) => setErrors({ form: errorMessage(failure) }),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Check the cool box</DialogTitle>
        <DialogDescription>
          Read the thermometer inside the box just before it leaves.
          {range ? ` It must be ${rangeText(range.minTempDeci, range.maxTempDeci)}.` : ""}
        </DialogDescription>
      </DialogHeader>
      <Field id="check-condition" label="The box carries" required error={errors.condition}>
        <SelectControl
          id="check-condition"
          value={condition}
          onChange={(value) => setCondition(value as ColdDispatchCondition)}
          placeholder="Choose"
          invalid={Boolean(errors.condition)}
          options={check.conditions.map((entry) => ({
            value: entry.condition,
            label: `${CONDITION_LABELS[entry.condition]} goods`,
          }))}
        />
      </Field>
      <Field id="check-box" label="Cool box" hint="Optional">
        <SelectControl
          id="check-box"
          value={unitId}
          onChange={setUnitId}
          placeholder={boxes.isPending ? "Loading…" : "Not registered"}
          noneLabel="Not registered"
          options={(boxes.data?.data ?? []).map((unit) => ({
            value: unit.id,
            label: `${unit.code} · ${unit.name}`,
          }))}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <TemperatureField
          id="check-temperature"
          label="Temperature inside"
          required
          error={errors.temperature}
          text={text}
          onText={(value) => {
            setText(value);
            setErrors((current) => ({ ...current, temperature: "" }));
          }}
        />
        <Field id="check-packs" label="Ice packs" hint="Optional" error={errors.packs}>
          <Input
            {...describedBy("check-packs", errors.packs)}
            inputMode="numeric"
            value={packs}
            onChange={(event) => setPacks(event.target.value)}
          />
        </Field>
      </div>
      <Field id="check-note" label="Note" hint="Optional">
        <Textarea
          id="check-note"
          value={note}
          maxLength={500}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      {errors.form ? <FormError message={errors.form} /> : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          Record check
        </Button>
      </DialogFooter>
    </form>
  );
}

"use client";

import {
  ABC_CLASSES,
  type AbcClass,
  type BinCountSheetDto,
  type CountPlanDto,
  type CountPlanRunDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { ClipboardCheck, Play, Printer } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { BarcodeSvg } from "@/components/barcode-svg";
import { Field, FormError } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
import { PrintRoot } from "@/components/print-root";
import { ErrorState, PageSkeleton } from "@/components/states";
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
import { useSession } from "@/features/auth/session";
import { useLocations } from "@/features/inventory/api";
import { errorMessage } from "@/features/settings/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { api } from "@/lib/api";
import { formatDateTime, formatRelative } from "@/lib/format";
import { stockLineText, useWarehouseMutation, warehouseKeys } from "./api";
import { WarehouseNav } from "./nav";
import { WithQuickCreate } from "@/features/quick-create/lazy-button";

/** What each class means, said once on the screen. */
const CLASS_TEXT: Readonly<Record<AbcClass, string>> = {
  A: "The few products that make 80 % of sales value — counted most often.",
  B: "The next 15 % of sales value.",
  C: "The rest, and products with stock but no sales.",
};

/** Usual frequencies when a class has no plan yet. */
const DEFAULT_DAYS: Readonly<Record<AbcClass, number>> = { A: 30, B: 60, C: 90 };

export type PlanRow = { abcClass: AbcClass; days: string; isActive: boolean };

/** The editor's rows: the branch's plans, and the usual frequency for a class without one. */
export function planRows(
  plans: readonly Pick<CountPlanDto, "abcClass" | "frequencyDays" | "isActive">[],
): PlanRow[] {
  return ABC_CLASSES.map((abcClass) => {
    const plan = plans.find((entry) => entry.abcClass === abcClass);
    return plan
      ? { abcClass, days: String(plan.frequencyDays), isActive: plan.isActive }
      : { abcClass, days: String(DEFAULT_DAYS[abcClass]), isActive: false };
  });
}

/** WMS-10: the plans as the API takes them, or the first problem. */
export function plansBody(
  rows: readonly PlanRow[],
):
  | { plans: { abcClass: AbcClass; frequencyDays: number; isActive: boolean }[] }
  | { error: string } {
  const plans = [];
  for (const row of rows) {
    const days = Number(row.days.trim());
    if (!/^\d+$/.test(row.days.trim()) || days < 1 || days > 366)
      return { error: `Class ${row.abcClass}: every 1 to 366 days` };
    plans.push({ abcClass: row.abcClass, frequencyDays: days, isActive: row.isActive });
  }
  return { plans };
}

const isDue = (plan: Pick<CountPlanDto, "nextDueAt">) =>
  new Date(plan.nextDueAt).getTime() <= Date.now();

/** Runs a plan now and shows the counts it opened. */
function RunForm({ plan, onDone }: { plan: CountPlanDto; onDone: () => void }) {
  const { activeBranch } = useSession();
  const locations = useLocations(activeBranch?.id ?? null);
  const mutation = useWarehouseMutation<CountPlanRunDto>();
  const [locationId, setLocationId] = useState("");
  const result = mutation.data;
  return (
    <div className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Count class {plan.abcClass} now</DialogTitle>
        <DialogDescription>
          Opens one cycle count per location that holds class {plan.abcClass} stock in bins (
          {plan.productCount} products). A location with a count already open is skipped.
        </DialogDescription>
      </DialogHeader>
      {result ? (
        <div className="flex flex-col gap-3" role="status">
          {result.stockCounts.length === 0 ? (
            <p className="text-sm">No count was opened.</p>
          ) : (
            <ul className="flex flex-col divide-y rounded-md border">
              {result.stockCounts.map((count) => (
                <li
                  key={count.id}
                  className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm"
                >
                  <span>
                    <Link
                      href={`/inventory/counts/${count.id}`}
                      className="font-mono font-medium hover:underline"
                    >
                      {count.number}
                    </Link>{" "}
                    · {count.location.name} · {count.lineCount} lines
                  </span>
                  <Button variant="outline" size="sm" asChild>
                    <Link href={`/warehouse/count-plans/sheets/${count.id}`}>
                      <Printer aria-hidden />
                      Bin sheet
                    </Link>
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {result.skippedLocations.length > 0 ? (
            <p className="text-sm text-muted-foreground">
              Skipped (a count is already open):{" "}
              {result.skippedLocations.map((location) => location.name).join(", ")}
            </p>
          ) : null}
          <DialogFooter>
            <Button onClick={onDone}>Close</Button>
          </DialogFooter>
        </div>
      ) : (
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            mutation.mutate(
              {
                method: "post",
                path: `/count-plans/${plan.id}/run`,
                body: { locationId: locationId || null },
              },
              {
                onSuccess: (run) =>
                  toast.success(
                    `${run.stockCounts.length} count${run.stockCounts.length === 1 ? "" : "s"} opened`,
                  ),
              },
            );
          }}
        >
          <Field id="run-location" label="Location" hint="Empty: every location with bins">
            <WithQuickCreate entity="location" onCreated={(created) => setLocationId(created.id)}>
              <SelectControl
                id="run-location"
                value={locationId}
                onChange={setLocationId}
                placeholder="Every location"
                noneLabel="Every location"
                options={(locations.data ?? [])
                  .filter((location) => location.type !== "quarantine")
                  .map((location) => ({
                    value: location.id,
                    label: `${location.code} · ${location.name}`,
                  }))}
              />
            </WithQuickCreate>
          </Field>
          <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onDone}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
              <Play aria-hidden />
              Open the counts
            </Button>
          </DialogFooter>
        </form>
      )}
    </div>
  );
}

function PlansEditor({
  plans,
  onRun,
}: {
  plans: readonly CountPlanDto[];
  onRun: (plan: CountPlanDto) => void;
}) {
  const { can, activeBranch } = useSession();
  const manage = can("count_plan.manage");
  const mutation = useWarehouseMutation<CountPlanDto[]>();
  const [rows, setRows] = useState<PlanRow[]>(() => planRows(plans));
  const [error, setError] = useState<string | null>(null);
  const dirty = JSON.stringify(rows) !== JSON.stringify(planRows(plans));
  const change = (abcClass: AbcClass, patch: Partial<PlanRow>) =>
    setRows((current) =>
      current.map((row) => (row.abcClass === abcClass ? { ...row, ...patch } : row)),
    );
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const body = plansBody(rows);
        if ("error" in body) return setError(body.error);
        setError(null);
        mutation.mutate(
          {
            method: "put",
            path: `/count-plans${activeBranch ? `?branchId=${activeBranch.id}` : ""}`,
            body,
          },
          { onSuccess: () => toast.success("Count plans saved") },
        );
      }}
    >
      <div className="grid gap-4 lg:grid-cols-3">
        {rows.map((row) => {
          const plan = plans.find((entry) => entry.abcClass === row.abcClass);
          return (
            <Card key={row.abcClass}>
              <CardHeader className="flex flex-row items-start justify-between gap-2">
                <CardTitle className="text-base">Class {row.abcClass}</CardTitle>
                {plan?.isActive ? (
                  isDue(plan) ? (
                    <Badge tone="warning">Due now</Badge>
                  ) : (
                    <Badge tone="neutral">Next {formatRelative(plan.nextDueAt)}</Badge>
                  )
                ) : (
                  <Badge tone="neutral">Off</Badge>
                )}
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <p className="text-sm text-muted-foreground">{CLASS_TEXT[row.abcClass]}</p>
                {plan ? (
                  <p className="text-sm">
                    {plan.productCount} products now · last counted{" "}
                    {plan.lastRunAt ? formatDateTime(plan.lastRunAt) : "never"}
                  </p>
                ) : null}
                <Field id={`plan-days-${row.abcClass}`} label="Count every (days)">
                  <Input
                    id={`plan-days-${row.abcClass}`}
                    inputMode="numeric"
                    value={row.days}
                    readOnly={!manage}
                    className="w-28 tabular-nums"
                    onChange={(event) => change(row.abcClass, { days: event.target.value })}
                  />
                </Field>
                <SwitchRow
                  id={`plan-active-${row.abcClass}`}
                  label="Counted on schedule"
                  description="The nightly job opens the counts when due."
                  checked={row.isActive}
                  onCheckedChange={(isActive) => change(row.abcClass, { isActive })}
                  disabled={!manage}
                />
                {manage && plan ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="self-start"
                    onClick={() => onRun(plan)}
                  >
                    <Play aria-hidden />
                    Count now
                  </Button>
                ) : null}
              </CardContent>
            </Card>
          );
        })}
      </div>
      <FormError message={error ?? (mutation.error ? errorMessage(mutation.error) : null)} />
      {manage ? (
        <Button
          type="submit"
          className="self-end"
          disabled={!dirty || mutation.isPending}
          aria-busy={mutation.isPending}
        >
          Save plans
        </Button>
      ) : null}
    </form>
  );
}

/** WMS-10: ABC cycle counting of the bins — how often each class is counted, and counting now. */
export function CountPlansScreen() {
  const { activeBranch } = useSession();
  const branchId = activeBranch?.id ?? "";
  // Kept here: a run refreshes the plans and remounts the editor, the result must stay open.
  const [running, setRunning] = useState<CountPlanDto | null>(null);
  const plans = useQuery({
    queryKey: [...warehouseKeys.all, "count-plans", branchId],
    queryFn: () => api.get<CountPlanDto[]>("/count-plans", { query: branchId ? { branchId } : {} }),
  });
  return (
    <>
      <PageHeader
        title="Warehouse"
        description="Cycle counting: products are ranked A, B, C by sales value, and each class is counted bin by bin on its own schedule — no full stock-take needed."
      />
      <WarehouseNav />
      {plans.isPending ? (
        <PageSkeleton rows={3} />
      ) : plans.isError ? (
        <ErrorState error={plans.error} onRetry={() => void plans.refetch()} />
      ) : (
        <PlansEditor key={JSON.stringify(plans.data)} plans={plans.data} onRun={setRunning} />
      )}
      <Dialog open={running !== null} onOpenChange={(open) => (open ? null : setRunning(null))}>
        <DialogContent>
          {running ? <RunForm plan={running} onDone={() => setRunning(null)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** WMS-10: a count's lines bin by bin in walking order, printed for the counter. */
export function BinCountSheetPage({ stockCountId }: { stockCountId: string }) {
  const router = useRouter();
  const sheet = useQuery({
    queryKey: [...warehouseKeys.all, "bin-sheet", stockCountId],
    queryFn: () =>
      api.get<BinCountSheetDto>(`/count-plans/sheets/${encodeURIComponent(stockCountId)}`),
  });
  const crumbs = [{ label: "Cycle counts", href: "/warehouse/count-plans" }];
  if (sheet.isPending || sheet.isError)
    return (
      <>
        <PageHeader title="Bin count sheet" breadcrumbs={crumbs} />
        {sheet.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={sheet.error} onRetry={() => void sheet.refetch()} />
        )}
      </>
    );
  const data = sheet.data;
  const groups: { bin: string; lines: (typeof data.lines)[number][] }[] = [];
  for (const line of data.lines) {
    const bin = line.bin?.code ?? "Outside bins";
    const last = groups[groups.length - 1];
    if (last && last.bin === bin) last.lines.push(line);
    else groups.push({ bin, lines: [line] });
  }
  const sheetBody = (
    <div className="flex flex-col gap-4 text-sm">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">
            Count {data.number} · {data.location.name}
          </h2>
          <p>Write what is on the shelf; do not look at the expected count on the screen first.</p>
        </div>
        <BarcodeSvg code={data.number} className="h-12 w-48" />
      </div>
      {groups.map((group) => (
        <section key={group.bin} aria-label={`Bin ${group.bin}`} className="break-inside-avoid">
          <h3 className="border-b py-1 font-mono font-semibold">{group.bin}</h3>
          <table className="w-full border-collapse">
            <thead className="sr-only">
              <tr>
                <th scope="col">Product</th>
                <th scope="col">SKU</th>
                <th scope="col">Counted</th>
              </tr>
            </thead>
            <tbody>
              {group.lines.map((line) => (
                <tr key={`${line.variant.id}-${line.batch?.id ?? ""}`} className="border-b">
                  <td className="py-1.5 pr-2">{stockLineText(line)}</td>
                  <td className="py-1.5 pr-2 font-mono text-xs">{line.variant.sku}</td>
                  <td className="w-32 py-1.5 text-right">________ {line.variant.unitCode}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
  return (
    <>
      <PageHeader
        title={`Bin count sheet · ${data.number}`}
        breadcrumbs={[...crumbs, { label: data.number }]}
        description={`${data.lines.length} lines in ${groups.length} places, in walking order.`}
        primaryAction={
          <Button onClick={() => window.print()}>
            <Printer aria-hidden />
            Print
          </Button>
        }
        actions={[
          {
            label: "Enter the counts",
            icon: ClipboardCheck,
            onSelect: () => router.push(`/inventory/counts/${data.stockCountId}`),
          },
        ]}
      />
      <Card>
        <CardContent className="pt-4 sm:pt-6">{sheetBody}</CardContent>
      </Card>
      <p className="mt-3 text-xs text-muted-foreground">
        Expected units are kept off the sheet so the count is blind; the count screen compares.
      </p>
      <PrintRoot page="A4" margin="12mm">
        {sheetBody}
      </PrintRoot>
    </>
  );
}

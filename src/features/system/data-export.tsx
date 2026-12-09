"use client";

import {
  businessDateOf,
  type MasterDataExportFormat,
  type MasterDataPersonalMode,
  type MasterDataTable,
  type MasterDataTableDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { DatabaseBackup, Download } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Choices } from "@/components/form/choices";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { api, ApiError } from "@/lib/api";
import { saveBlob } from "@/lib/download";
import { queryKeys } from "@/lib/query";
import {
  areaPicked,
  exportProblem,
  exportQuery,
  fallbackFileName,
  groupByArea,
  pickSummary,
  withArea,
  type MasterDataAreaGroup,
} from "./data-export-model";

const FORMAT_OPTIONS = [
  {
    value: "xlsx",
    label: "Workbook (XLSX)",
    note: "One sheet per table, with an About sheet saying what is in it.",
  },
  { value: "csv", label: "CSV", note: "One table, for another system to load." },
] as const satisfies readonly { value: MasterDataExportFormat; label: string; note: string }[];

const PERSONAL_OPTIONS = [
  {
    value: "masked",
    label: "Masked",
    note: "NID, phone, bank and wallet account numbers show only their last four characters.",
  },
  {
    value: "full",
    label: "In full",
    note: "Numbers are written whole. Recorded in the audit log.",
  },
] as const satisfies readonly { value: MasterDataPersonalMode; label: string; note: string }[];

function AreaFieldset({
  group,
  picked,
  onChange,
}: {
  group: MasterDataAreaGroup;
  picked: ReadonlySet<MasterDataTable>;
  onChange: (next: Set<MasterDataTable>) => void;
}) {
  const areaId = `area-${group.area}`;
  const state = areaPicked(group, picked);
  return (
    <fieldset className="flex flex-col gap-2 rounded-lg border p-3">
      <legend className="sr-only">{group.label}</legend>
      <div className="flex min-h-11 items-center gap-3 sm:min-h-0">
        <Checkbox
          id={areaId}
          checked={state}
          onCheckedChange={(value) => onChange(withArea(picked, group, value === true))}
        />
        <Label htmlFor={areaId} className="font-semibold">
          {group.label}
        </Label>
      </div>
      <ul className="grid gap-1 ps-7 sm:grid-cols-2">
        {group.tables.map((table) => {
          const id = `table-${table.key}`;
          return (
            <li key={table.key} className="flex min-h-11 items-center gap-3 sm:min-h-8">
              <Checkbox
                id={id}
                checked={picked.has(table.key)}
                onCheckedChange={(value) => {
                  const next = new Set(picked);
                  if (value === true) next.add(table.key);
                  else next.delete(table.key);
                  onChange(next);
                }}
              />
              <Label htmlFor={id} className="flex min-w-0 flex-1 justify-between gap-2 font-normal">
                <span className="truncate">{table.label}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  {table.rows.toLocaleString("en-US")}
                </span>
              </Label>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}

function ExportForm({ tables }: { tables: readonly MasterDataTableDto[] }) {
  const [picked, setPicked] = useState<Set<MasterDataTable>>(
    () => new Set(tables.map((table) => table.key)),
  );
  const [format, setFormat] = useState<MasterDataExportFormat>("xlsx");
  const [personal, setPersonal] = useState<MasterDataPersonalMode>("masked");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const groups = groupByArea(tables);
  const problem = exportProblem(picked, format);

  const download = async () => {
    setConfirming(false);
    setBusy(true);
    setFailure(null);
    try {
      const fallback = fallbackFileName(format, picked, businessDateOf(new Date()));
      const { blob, fileName } = await api.download("/data-exports/master", fallback, {
        query: exportQuery(tables, picked, format, personal),
      });
      saveBlob(fileName, blob);
      toast.success(`${fileName} downloaded`);
    } catch (error) {
      setFailure(
        error instanceof ApiError ? error.message : "The export failed. Try again in a moment.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <Card>
        <CardHeader>
          <CardTitle>Tables</CardTitle>
          <CardDescription>{pickSummary(tables, picked)}</CardDescription>
          <div className="flex flex-wrap gap-2 pt-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPicked(new Set(tables.map((table) => table.key)))}
            >
              Select all
            </Button>
            <Button variant="outline" size="sm" onClick={() => setPicked(new Set())}>
              Clear
            </Button>
          </div>
        </CardHeader>
        <CardContent className="grid gap-3 lg:grid-cols-2">
          {groups.map((group) => (
            <AreaFieldset key={group.area} group={group} picked={picked} onChange={setPicked} />
          ))}
        </CardContent>
      </Card>
      <Card className="h-fit xl:sticky xl:top-4">
        <CardHeader>
          <CardTitle>File</CardTitle>
          <CardDescription>
            Values are written as stored (amounts in paisa, quantities in milli-units), with the
            column names as headers. Passwords, PINs and keys are never written.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <Choices
            name="format"
            legend="Format"
            value={format}
            options={FORMAT_OPTIONS}
            onChange={setFormat}
            columns="grid-cols-1"
          />
          <Choices
            name="personal"
            legend="Identity, phone and bank numbers"
            value={personal}
            options={PERSONAL_OPTIONS}
            onChange={setPersonal}
            columns="grid-cols-1"
          />
          {problem ? (
            <p className="text-sm text-muted-foreground" id="export-problem">
              {problem}
            </p>
          ) : null}
          {failure ? <Alert tone="destructive" title={failure} /> : null}
          <Button
            disabled={problem !== null || busy}
            aria-describedby={problem ? "export-problem" : undefined}
            onClick={() => (personal === "full" ? setConfirming(true) : void download())}
          >
            <Download aria-hidden />
            {busy ? "Preparing the file…" : "Download"}
          </Button>
        </CardContent>
      </Card>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Export numbers in full?"
        description="The file will hold whole NID, phone, bank and wallet account numbers. Keep it somewhere only you can open, and delete it when you are done. The export is recorded in the audit log."
        confirmLabel="Download with full numbers"
        onConfirm={() => void download()}
      />
    </div>
  );
}

function TablesOrState() {
  const tables = useQuery({
    queryKey: queryKeys.masterDataTables,
    queryFn: () => api.get<MasterDataTableDto[]>("/data-exports/master/tables"),
  });
  if (tables.isPending) return <PageSkeleton />;
  if (tables.isError) {
    return <ErrorState error={tables.error} onRetry={() => void tables.refetch()} />;
  }
  if (tables.data.length === 0) {
    return (
      <EmptyState
        icon={DatabaseBackup}
        title="Nothing to export"
        description="No master tables are available to your account."
      />
    );
  }
  return <ExportForm tables={tables.data} />;
}

/** ADM-03 (D-230): every master table as a workbook, or one table as CSV. */
export function DataExport() {
  return (
    <>
      <PageHeader
        title="Data export"
        description="The lists the business runs on — products, prices, customers, suppliers, people and settings — to keep or to move to another system. Sales, ledgers and documents export from their reports."
      />
      <TablesOrState />
    </>
  );
}

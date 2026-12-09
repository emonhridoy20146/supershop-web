"use client";

import {
  IMPORT_COLUMNS,
  IMPORT_PREVIEW_HOURS,
  MAX_IMPORT_FILE_BYTES,
  MAX_IMPORT_ROWS,
  paisa,
  type ImportFormat,
  type ImportJobDto,
  type ImportType,
  type Permission,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Download, FileSpreadsheet, History, Trash2, Upload } from "lucide-react";
import { parseAsString, useQueryState } from "nuqs";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { inventoryKeys } from "@/features/inventory/api";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { fileSizeProblem } from "@/lib/file-limits";
import { ApiError, api } from "@/lib/api";
import { saveBlob } from "@/lib/download";
import { formatDateTime } from "@/lib/format";
import { queryKeys } from "@/lib/query";

const TYPES: Readonly<
  Record<ImportType, { label: string; description: string; permission: Permission }>
> = {
  products: {
    label: "Products",
    description:
      "Create products and update existing ones by SKU: names, category, brand, unit, prices, barcodes.",
    permission: "product.import",
  },
  opening_stock: {
    label: "Opening stock",
    description:
      "Quantities, costs, batches and expiry of the stock already on the shelves when the shop starts using SuperShop.",
    permission: "stock.import",
  },
};

const importKeys = {
  all: ["imports"] as const,
  list: (type: string) => ["imports", "list", type] as const,
  job: (id: string) => ["imports", "job", id] as const,
};

/** `productsCreated` → "Products created"; amounts (`…Paisa`) are shown as money. */
export function summaryLabel(key: string): string {
  const words = key
    .replace(/Paisa$/, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase();
  const text = words === "value" ? "stock value" : words;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

async function download(path: string, fallback: string, query?: Record<string, string>) {
  try {
    const { blob, fileName } = await api.download(path, fallback, query ? { query } : {});
    saveBlob(fileName, blob);
  } catch (error) {
    toast.error(errorMessage(error));
  }
}

function Summary({ job }: { job: ImportJobDto }) {
  const entries = Object.entries(job.summary);
  if (entries.length === 0) return null;
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {entries.map(([key, value]) => (
        <div key={key} className="rounded-md border p-3">
          <dt className="text-xs text-muted-foreground">{summaryLabel(key)}</dt>
          <dd className="text-lg font-semibold tabular-nums">
            {key.endsWith("Paisa") ? <Money value={paisa(value)} /> : value.toLocaleString("en-US")}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function JobStatus({ job }: { job: ImportJobDto }) {
  if (job.status === "committed") return <Badge tone="success">Imported</Badge>;
  if (job.status === "discarded") return <Badge tone="neutral">Discarded</Badge>;
  return <Badge tone="info">Preview</Badge>;
}

function Preview({ job, onDone }: { job: ImportJobDto; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState<"commit" | "skip" | "discard" | null>(null);
  const [filter, setFilter] = useState("");
  const action = useMutation({
    mutationFn: (kind: "commit" | "skip" | "discard") =>
      kind === "discard"
        ? api.post<ImportJobDto>(`/imports/${job.id}/discard`)
        : api.post<ImportJobDto>(`/imports/${job.id}/commit`, { skipInvalid: kind === "skip" }),
    onSuccess: (result) => {
      queryClient.setQueryData(importKeys.job(job.id), result);
      void queryClient.invalidateQueries({ queryKey: importKeys.all });
      if (result.status === "committed") {
        // New products, prices and stock: refresh what shows them.
        void queryClient.invalidateQueries({ queryKey: queryKeys.products() });
        void queryClient.invalidateQueries({ queryKey: inventoryKeys.all });
      }
    },
  });
  const preview = job.status === "preview";
  const shown = job.errors.filter((error) =>
    filter
      ? `${error.row} ${error.column ?? ""} ${error.message}`
          .toLowerCase()
          .includes(filter.toLowerCase())
      : true,
  );
  const text = {
    commit: {
      title: `Import ${job.validCount.toLocaleString("en-US")} rows?`,
      description:
        job.type === "products"
          ? "Products are created and updated as shown. Price changes take effect at once and are recorded in each product's price history."
          : "Stock is added to the branch at the costs in the file. This is recorded as opening stock in the stock ledger.",
      label: "Import",
    },
    skip: {
      title: `Import the ${job.validCount.toLocaleString("en-US")} valid rows?`,
      description: `The ${job.errorCount.toLocaleString("en-US")} rows with problems are left out. Fix them in the file and import it again later.`,
      label: "Import valid rows",
    },
    discard: {
      title: "Discard this preview?",
      description: "Nothing from the file is imported.",
      label: "Discard",
    },
  } as const;
  const kind = confirming ?? "commit";

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <CardTitle className="flex flex-wrap items-center gap-2 text-base">
            <FileSpreadsheet className="size-4 text-muted-foreground" aria-hidden />
            <span className="truncate">{job.fileName ?? "Uploaded file"}</span>
            <JobStatus job={job} />
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            {TYPES[job.type].label}
            {job.branch ? ` for ${job.branch.code}` : ""} · {job.rowCount.toLocaleString("en-US")}{" "}
            rows · uploaded {formatDateTime(job.createdAt)}
            {job.createdBy ? ` by ${job.createdBy.name}` : ""}
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={onDone}>
          Start another
        </Button>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {job.status === "committed" ? (
          <Alert tone="success" title="Imported">
            {formatDateTime(job.committedAt ?? job.createdAt)}
            {job.committedBy ? ` by ${job.committedBy.name}` : ""}.
          </Alert>
        ) : job.status === "discarded" ? (
          <Alert tone="info" title="Discarded">
            Nothing from this file was imported.
          </Alert>
        ) : job.errorCount === 0 ? (
          <Alert tone="success" title="Every row is ready">
            Check what will change below, then import. The preview is kept until{" "}
            {formatDateTime(job.expiresAt)}.
          </Alert>
        ) : (
          <Alert
            tone="warning"
            title={`${job.errorCount.toLocaleString("en-US")} of ${job.rowCount.toLocaleString("en-US")} rows have problems`}
          >
            Fix them in the file and upload it again, or import only the{" "}
            {job.validCount.toLocaleString("en-US")} valid rows.
          </Alert>
        )}
        <Summary job={job} />
        {job.errors.length > 0 ? (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <h3 className="text-sm font-medium">
                Problems
                {job.errorCount > job.errors.length
                  ? ` (first ${job.errors.length} of ${job.errorCount.toLocaleString("en-US")})`
                  : ""}
              </h3>
              <Input
                aria-label="Filter problems"
                placeholder="Filter by row, column or text"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
                className="w-full sm:w-64"
              />
            </div>
            <div className="max-h-96 overflow-auto rounded-lg border">
              <Table>
                <caption className="sr-only">Rows with problems</caption>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="w-16">Row</TableHead>
                    <TableHead className="w-40">Column</TableHead>
                    <TableHead>Problem</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shown.map((error, index) => (
                    <TableRow key={`${error.row}-${error.column ?? ""}-${index}`}>
                      <TableCell className="tabular-nums">{error.row}</TableCell>
                      <TableCell className="font-mono text-xs">{error.column ?? "—"}</TableCell>
                      <TableCell className="min-w-56">{error.message}</TableCell>
                    </TableRow>
                  ))}
                  {shown.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={3} className="text-center text-muted-foreground">
                        No problem matches “{filter}”.
                      </TableCell>
                    </TableRow>
                  ) : null}
                </TableBody>
              </Table>
            </div>
          </div>
        ) : null}
        {preview ? (
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => setConfirming("discard")}
              disabled={action.isPending}
            >
              <Trash2 aria-hidden />
              Discard
            </Button>
            {job.errorCount > 0 && job.validCount > 0 ? (
              <Button onClick={() => setConfirming("skip")} disabled={action.isPending}>
                <Upload aria-hidden />
                Import {job.validCount.toLocaleString("en-US")} valid rows
              </Button>
            ) : null}
            {job.errorCount === 0 ? (
              <Button onClick={() => setConfirming("commit")} disabled={action.isPending}>
                <Upload aria-hidden />
                Import {job.validCount.toLocaleString("en-US")} rows
              </Button>
            ) : null}
          </div>
        ) : null}
      </CardContent>
      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(next) => (next ? undefined : setConfirming(null))}
        title={text[kind].title}
        description={text[kind].description}
        confirmLabel={text[kind].label}
        destructive={kind === "discard"}
        pending={action.isPending}
        onConfirm={() =>
          action.mutate(kind, {
            onSuccess: (result) => {
              setConfirming(null);
              toast.success(result.status === "committed" ? "Imported" : "Preview discarded");
            },
            onError: (error) => {
              setConfirming(null);
              toast.error(errorMessage(error));
              void queryClient.invalidateQueries({ queryKey: importKeys.job(job.id) });
            },
          })
        }
      />
    </Card>
  );
}

function UploadStep({ onUploaded }: { onUploaded: (job: ImportJobDto) => void }) {
  const { can, activeBranch } = useSession();
  const available = (Object.keys(TYPES) as ImportType[]).filter((type) =>
    can(TYPES[type].permission),
  );
  const [type, setType] = useState<ImportType>(available[0] ?? "products");
  const [format, setFormat] = useState<ImportFormat>("xlsx");
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const upload = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.set("type", type);
      form.set("file", file);
      return api.upload<ImportJobDto>("/imports", form);
    },
  });

  const choose = (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (!/\.(csv|xlsx)$/i.test(file.name)) {
      setError("Use a CSV or XLSX file (the template is a good start)");
      return;
    }
    const tooLarge = fileSizeProblem(file, MAX_IMPORT_FILE_BYTES);
    if (tooLarge) {
      setError(tooLarge);
      return;
    }
    upload.mutate(file, {
      onSuccess: onUploaded,
      onError: (failure) =>
        setError(
          failure instanceof ApiError
            ? (failure.fieldErrors[0]?.message ?? failure.message)
            : errorMessage(failure),
        ),
    });
  };

  if (available.length === 0)
    return (
      <Alert tone="info" title="View only">
        Importing needs the “Import products” or “Import opening stock” permission.
      </Alert>
    );

  const columns = IMPORT_COLUMNS[type];
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Import a file</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="import-type" className="text-sm font-medium">
              What to import
            </label>
            <SelectControl
              id="import-type"
              value={type}
              onChange={(value) => {
                setError(null);
                setType(value as ImportType);
              }}
              placeholder="Choose"
              options={available.map((value) => ({ value, label: TYPES[value].label }))}
            />
            <p className="text-xs text-muted-foreground">{TYPES[type].description}</p>
            {type === "opening_stock" ? (
              <p className="text-xs font-medium">
                Into branch {activeBranch ? `${activeBranch.code} · ${activeBranch.name}` : "—"}{" "}
                (change it in the branch switcher).
              </p>
            ) : null}
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">1. Get the template</span>
            <div className="flex flex-wrap gap-2">
              <SelectControl
                id="import-format"
                ariaLabel="Template format"
                value={format}
                onChange={(value) => setFormat(value as ImportFormat)}
                placeholder="Format"
                options={[
                  { value: "xlsx", label: "Excel (.xlsx)" },
                  { value: "csv", label: "CSV" },
                ]}
              />
              <Button
                variant="outline"
                onClick={() =>
                  void download(`/imports/templates/${type}`, `${type}-template.${format}`, {
                    format,
                  })
                }
              >
                <Download aria-hidden />
                Download template
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Up to {MAX_IMPORT_ROWS[type].toLocaleString("en-US")} rows and{" "}
              {MAX_IMPORT_FILE_BYTES / 1024 / 1024} MB. A preview is kept for {IMPORT_PREVIEW_HOURS}{" "}
              hours.
            </p>
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">2. Upload the filled file</span>
          <div
            className="flex flex-col items-center gap-2 rounded-lg border border-dashed p-6 text-center"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              choose(event.dataTransfer.files[0]);
            }}
          >
            <FileSpreadsheet className="size-8 text-muted-foreground" aria-hidden />
            <p className="text-sm text-muted-foreground">Drop a CSV or XLSX file here, or</p>
            <Button
              onClick={() => input.current?.click()}
              disabled={upload.isPending}
              aria-busy={upload.isPending}
            >
              <Upload aria-hidden />
              {upload.isPending ? "Checking the file…" : "Choose file"}
            </Button>
            <input
              ref={input}
              type="file"
              accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              aria-label="File to import"
              tabIndex={-1}
              onChange={(event) => {
                choose(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
            {error ? (
              <p role="alert" className="text-sm font-medium text-destructive-strong">
                {error}
              </p>
            ) : null}
            <p className="text-xs text-muted-foreground">
              Nothing is changed until you check the preview and import it.
            </p>
          </div>
        </div>
        <details className="rounded-md border p-3 text-sm">
          <summary className="cursor-pointer font-medium">
            Columns of the {TYPES[type].label.toLowerCase()} file
          </summary>
          <div className="mt-3 overflow-x-auto">
            <Table>
              <caption className="sr-only">Columns</caption>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Column</TableHead>
                  <TableHead>Required</TableHead>
                  <TableHead>What goes in it</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {columns.map((column) => (
                  <TableRow key={column.key}>
                    <TableCell className="whitespace-nowrap">
                      {column.label}
                      <span className="block font-mono text-xs text-muted-foreground">
                        {column.key}
                      </span>
                    </TableCell>
                    <TableCell>{column.required ? "Yes" : "—"}</TableCell>
                    <TableCell className="min-w-48">{column.description || "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </details>
      </CardContent>
    </Card>
  );
}

function RecentImports({ onOpen }: { onOpen: (id: string) => void }) {
  const jobs = useQuery({
    queryKey: importKeys.list("all"),
    queryFn: () => api.list<ImportJobDto>("/imports", { query: { pageSize: 10 } }),
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <History className="size-4 text-muted-foreground" aria-hidden />
          Recent imports
        </CardTitle>
      </CardHeader>
      <CardContent>
        {jobs.isPending ? (
          <PageSkeleton />
        ) : jobs.isError ? (
          <ErrorState error={jobs.error} onRetry={() => void jobs.refetch()} />
        ) : jobs.data.data.length === 0 ? (
          <EmptyState
            icon={FileSpreadsheet}
            title="No imports yet"
            description="Files you upload are listed here with what they changed."
          />
        ) : (
          <ul className="flex flex-col divide-y">
            {jobs.data.data.map((job) => (
              <li key={job.id}>
                <button
                  type="button"
                  onClick={() => onOpen(job.id)}
                  className="flex w-full items-center justify-between gap-2 rounded-sm py-2 text-left hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-medium">
                      {job.fileName ?? "Uploaded file"}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {TYPES[job.type].label} · {job.rowCount.toLocaleString("en-US")} rows ·{" "}
                      {formatDateTime(job.createdAt)}
                    </span>
                  </span>
                  <JobStatus job={job} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function ExportCard() {
  const [format, setFormat] = useState<ImportFormat>("xlsx");
  const [status, setStatus] = useState("all");
  const [busy, setBusy] = useState(false);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Export products</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">
          In the import layout: change the file and import it back to update many products at once.
        </p>
        <div className="grid grid-cols-2 gap-2">
          <SelectControl
            id="export-status"
            ariaLabel="Which products"
            value={status}
            onChange={setStatus}
            placeholder="Products"
            options={[
              { value: "all", label: "All products" },
              { value: "active", label: "Active" },
              { value: "discontinued", label: "Discontinued" },
              { value: "blocked", label: "Blocked" },
            ]}
          />
          <SelectControl
            id="export-format"
            ariaLabel="Export format"
            value={format}
            onChange={(value) => setFormat(value as ImportFormat)}
            placeholder="Format"
            options={[
              { value: "xlsx", label: "Excel (.xlsx)" },
              { value: "csv", label: "CSV" },
            ]}
          />
        </div>
        <Button
          variant="outline"
          disabled={busy}
          aria-busy={busy}
          onClick={async () => {
            setBusy(true);
            await download("/exports/products", `products.${format}`, { format, status });
            setBusy(false);
          }}
        >
          <Download aria-hidden />
          {busy ? "Preparing…" : "Export"}
        </Button>
      </CardContent>
    </Card>
  );
}

/** CAT-11 / INV-10: bulk import with a validation preview, and export in the same layout. */
export function ImportWizard() {
  const { can } = useSession();
  const queryClient = useQueryClient();
  const [jobId, setJobId] = useQueryState("job", parseAsString.withOptions({ history: "push" }));
  const job = useQuery({
    queryKey: importKeys.job(jobId ?? "none"),
    queryFn: () => api.get<ImportJobDto>(`/imports/${jobId ?? ""}`),
    enabled: jobId !== null,
  });
  const canImport = can("product.import") || can("stock.import");

  return (
    <>
      <PageHeader
        title="Import and export"
        description="Bring in products and opening stock from a spreadsheet: every row is checked first and nothing changes until you import the preview."
      />
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-6 xl:col-span-2">
          {jobId === null ? (
            canImport ? (
              <UploadStep
                onUploaded={(uploaded) => {
                  queryClient.setQueryData(importKeys.job(uploaded.id), uploaded);
                  void queryClient.invalidateQueries({ queryKey: importKeys.all });
                  void setJobId(uploaded.id);
                }}
              />
            ) : (
              <Alert tone="info" title="View only">
                Importing needs the “Import products” or “Import opening stock” permission.
              </Alert>
            )
          ) : job.isPending ? (
            <PageSkeleton />
          ) : job.isError ? (
            <ErrorState error={job.error} onRetry={() => void job.refetch()} />
          ) : (
            <Preview job={job.data} onDone={() => void setJobId(null)} />
          )}
          {jobId !== null && job.data?.status === "committed" ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <CheckCircle2 className="size-4 text-success-strong" aria-hidden />
              The changes are in the product list
              {job.data.type === "opening_stock" ? " and stock" : ""}.
            </p>
          ) : null}
        </div>
        <div className="flex flex-col gap-6">
          {canImport ? <RecentImports onOpen={(id) => void setJobId(id)} /> : null}
          {can("product.export") ? <ExportCard /> : null}
        </div>
      </div>
    </>
  );
}

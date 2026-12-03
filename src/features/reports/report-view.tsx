"use client";

import {
  addBusinessDays,
  businessDateOf,
  CASH_ACCOUNT_TYPE_LABELS,
  REPORT_GROUP_PERMISSIONS,
  reportDefinition,
  type AccountDto,
  type CatalogSearchResultDto,
  type ReportColumnDto,
  type ReportDefinition,
  type ReportDto,
  type ReportRowDto,
  type SupplierListItemDto,
  type UserListItemDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { FileSpreadsheet, FileText } from "lucide-react";
import { parseAsString, useQueryStates } from "nuqs";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { SavedViewsMenu } from "@/components/data-table/saved-views";
import { EntityPicker } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { PageHeader } from "@/components/page-header";
import {
  ReportLayout,
  type ReportColumn,
  type ReportFigure,
} from "@/components/report/report-layout";
import { EmptyState } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSession } from "@/features/auth/session";
import { useCashAccounts } from "@/features/cash/api";
import { useAllCategories } from "@/features/catalog/api";
import { searchResultName } from "@/features/inventory/line-items";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { searchCatalog } from "@/features/suppliers/api";
import { api } from "@/lib/api";
import { saveBlob } from "@/lib/download";
import { formatDate } from "@/lib/format";
import {
  compareCells,
  csvCell,
  formatCell,
  groupByLabel,
  isNumericKind,
  linkHref,
} from "./report-cells";

const DAY_CHOICES = [7, 15, 30, 60, 90, 180, 365];

/** The URL parameters of a report screen, all strings ("" when not set). */
export const REPORT_PARAMS = {
  from: parseAsString.withDefault(""),
  to: parseAsString.withDefault(""),
  asOf: parseAsString.withDefault(""),
  branch: parseAsString.withDefault(""),
  groupBy: parseAsString.withDefault(""),
  category: parseAsString.withDefault(""),
  supplier: parseAsString.withDefault(""),
  supplierName: parseAsString.withDefault(""),
  variant: parseAsString.withDefault(""),
  variantName: parseAsString.withDefault(""),
  account: parseAsString.withDefault(""),
  cashAccount: parseAsString.withDefault(""),
  cashier: parseAsString.withDefault(""),
  cashierName: parseAsString.withDefault(""),
  days: parseAsString.withDefault(""),
};

export type ReportParams = { [K in keyof typeof REPORT_PARAMS]: string };

/**
 * The API query of a report: only the filters it takes, a period always set (the last 7 days
 * when none is chosen), defaults left to the server.
 */
export function reportQuery(
  definition: Pick<ReportDefinition, "filters">,
  params: ReportParams,
  today: string,
): Record<string, string> {
  const query: Record<string, string> = {};
  const takes = new Set(definition.filters);
  if (takes.has("period")) {
    query.from = params.from || addBusinessDays(today, -6);
    query.to = params.to || today;
  }
  if (takes.has("asOf") && params.asOf) query.asOf = params.asOf;
  if (takes.has("branch") && params.branch) query.branchId = params.branch;
  if (takes.has("groupBy") && params.groupBy) query.groupBy = params.groupBy;
  if (takes.has("category") && params.category) query.categoryId = params.category;
  if (takes.has("supplier") && params.supplier) query.supplierId = params.supplier;
  if (takes.has("variant") && params.variant) query.variantId = params.variant;
  if (takes.has("account") && params.account) query.accountId = params.account;
  if (takes.has("cashAccount") && params.cashAccount) query.cashAccountId = params.cashAccount;
  if (takes.has("cashier") && params.cashier) query.cashierId = params.cashier;
  if (takes.has("days") && params.days) query.days = params.days;
  return query;
}

/**
 * RPT-09: the saved-views screen of a report. Screen names take lower-case letters, digits,
 * dashes and dots, so `sales_summary` saves under `report.sales-summary`.
 */
export function reportScreen(key: string): string {
  return `report.${key.replaceAll("_", "-")}`;
}

/** The label of a report's "days" filter. */
export function daysLabel(key: string): string {
  if (key === "stock_expiry") return "Expiring within";
  if (key === "stock_cover") return "Sales rate over the last";
  return "Not sold for";
}

/** The period line of a report that takes "days". */
export function daysPeriod(key: string, days: number, today: string): string {
  if (key === "stock_expiry") return `Expiring within ${days} days of ${today}`;
  if (key === "stock_cover") return `Sales rate over the ${days} days to ${today}`;
  return `Not sold in the ${days} days to ${today}`;
}

/** What a report needs before it can run (the general ledger needs an account). */
export function missingFilter(
  definition: Pick<ReportDefinition, "key">,
  params: Pick<ReportParams, "account">,
): string | null {
  if (definition.key === "general_ledger" && !params.account) return "Choose an account";
  return null;
}

/** Figures above the table: the totals of up to four money columns, then the row count. */
export function reportFigures(
  columns: readonly ReportColumnDto[],
  data: Pick<ReportDto, "totals" | "total">,
): { label: string; text: string }[] {
  const figures = columns
    .filter((column) => column.kind === "money" && data.totals?.[column.key] != null)
    .slice(0, 3)
    .map((column) => ({
      label: column.label,
      text: formatCell(column.kind, data.totals?.[column.key] ?? null),
    }));
  return [...figures, { label: "Rows", text: data.total.toLocaleString("en-US") }];
}

const searchSuppliers = async (q: string) =>
  (
    await api.list<SupplierListItemDto>("/suppliers", {
      query: { q, status: "active", pageSize: 20, sort: "name" },
    })
  ).data;

const searchUsers = async (q: string) =>
  (
    await api.list<UserListItemDto>("/users", {
      query: { q, status: "all", pageSize: 20, sort: "name" },
    })
  ).data;

function FilterField({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="flex w-full flex-col gap-1.5 sm:w-64">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

/** RPT-02…07, ACC-06, INV-08/09: any report of the centre, run on the server. */
export function ReportView({ reportKey }: { reportKey: string }) {
  const { can, me, activeBranch } = useSession();
  const definition = reportDefinition(reportKey);
  const today = businessDateOf(new Date());
  const [params, setParams] = useQueryStates(REPORT_PARAMS, { history: "replace" });
  const [downloading, setDownloading] = useState(false);
  const takes = new Set(definition?.filters ?? []);
  // A report may name a permission of its own on top of its group's (consolidation, FIN-06).
  const allowed = definition
    ? can(REPORT_GROUP_PERMISSIONS[definition.group]) &&
      (!("permission" in definition) || !definition.permission || can(definition.permission))
    : false;
  const query = definition ? reportQuery(definition, params, today) : {};
  const missing = definition ? missingFilter(definition, params) : null;
  const report = useQuery({
    queryKey: ["reports", reportKey, query],
    queryFn: () => api.get<ReportDto>(`/reports/${reportKey}`, { query }),
    enabled: Boolean(definition) && allowed && missing === null,
  });
  const categories = useAllCategories("all");
  const accounts = useQuery({
    queryKey: ["accounts"],
    queryFn: () => api.get<AccountDto[]>("/accounts"),
    enabled: takes.has("account") && can("account.view"),
  });
  const cashAccounts = useCashAccounts(params.branch ? { branchId: params.branch } : {}, {
    enabled: takes.has("cashAccount") && can("cash_account.view"),
  });

  if (!definition)
    return (
      <>
        <PageHeader
          title="Report not found"
          breadcrumbs={[{ label: "Reports", href: "/reports" }, { label: "Not found" }]}
        />
        <EmptyState title="No such report" description="Choose a report from the report centre." />
      </>
    );
  if (!allowed)
    return (
      <>
        <PageHeader
          title={definition.title}
          breadcrumbs={[{ label: "Reports", href: "/reports" }, { label: definition.title }]}
        />
        <Alert tone="warning" title="Not in your role">
          This report needs the permission to see {definition.group} reports
          {"permission" in definition && definition.permission === "consolidation.view"
            ? " and consolidated reports, and access to every branch"
            : ""}
          .
        </Alert>
      </>
    );

  const data = report.data;
  const used = data?.filters ?? {};
  const shown = (key: string, fallback: string) => {
    const value = used[key];
    return value === null || value === undefined ? fallback : String(value);
  };
  const period = takes.has("period")
    ? query.from === query.to
      ? formatDate(query.from ?? today)
      : `${formatDate(query.from ?? today)} – ${formatDate(query.to ?? today)}`
    : takes.has("asOf")
      ? `As of ${formatDate(shown("asOf", params.asOf || today))}`
      : takes.has("days")
        ? daysPeriod(
            reportKey,
            Number(shown("days", params.days || String(definition.defaultDays ?? 30))),
            formatDate(today),
          )
        : `As of ${formatDate(today)}`;
  const branch = me.branches.find((entry) => entry.id === params.branch);
  const passOn = new URLSearchParams(
    Object.entries({ from: query.from, to: query.to, branch: params.branch }).flatMap(
      ([key, value]) => (value ? [[key, value]] : []),
    ),
  ).toString();

  const columns: ReportColumn<ReportRowDto>[] = (data?.columns ?? []).map((column) => {
    const total = data?.totals?.[column.key];
    return {
      id: column.key,
      header: column.label,
      align: isNumericKind(column.kind) ? "right" : "left",
      cell: (row) => formatCell(column.kind, row.cells[column.key] ?? null),
      csv: (row) => String(csvCell(column.kind, row.cells[column.key] ?? null)),
      compare: (a, b) => compareCells(a.cells[column.key] ?? null, b.cells[column.key] ?? null),
      ...(total !== null && total !== undefined
        ? {
            total: {
              display: formatCell(column.kind, total),
              csv: String(csvCell(column.kind, total)),
            },
          }
        : {}),
    };
  });
  const rowKeys = new WeakMap((data?.rows ?? []).map((row, index) => [row, String(index)]));
  const figures: ReportFigure[] = data
    ? reportFigures(data.columns, data).map((figure) => ({
        label: figure.label,
        value: figure.text,
      }))
    : [];

  const download = async (format: "xlsx" | "pdf") => {
    setDownloading(true);
    try {
      const { blob, fileName } = await api.download(
        `/reports/${reportKey}/export`,
        `${reportKey}.${format}`,
        { query: { ...query, format } },
      );
      saveBlob(fileName, blob);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setDownloading(false);
    }
  };

  const filters = (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        {takes.has("asOf") ? (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="report-as-of">As of</Label>
            <Input
              id="report-as-of"
              type="date"
              value={params.asOf || today}
              max={today}
              onChange={(event) => void setParams({ asOf: event.target.value })}
              className="w-44"
            />
          </div>
        ) : null}
        {takes.has("groupBy") && definition.groupBy ? (
          <FilterField id="report-group-by" label="Show">
            <SelectControl
              id="report-group-by"
              value={params.groupBy || (definition.groupBy[0] ?? "")}
              onChange={(value) => void setParams({ groupBy: value })}
              placeholder="Show"
              options={definition.groupBy.map((value) => ({
                value,
                label: groupByLabel(value),
              }))}
            />
          </FilterField>
        ) : null}
        {takes.has("days") ? (
          <FilterField id="report-days" label={daysLabel(reportKey)}>
            <SelectControl
              id="report-days"
              value={params.days || String(definition.defaultDays ?? 30)}
              onChange={(value) => void setParams({ days: value })}
              placeholder="Days"
              options={DAY_CHOICES.map((value) => ({
                value: String(value),
                label: `${value} days`,
              }))}
            />
          </FilterField>
        ) : null}
        {takes.has("category") ? (
          <FilterField id="report-category" label="Category">
            <SelectControl
              id="report-category"
              value={params.category}
              onChange={(value) => void setParams({ category: value })}
              placeholder="Every category"
              noneLabel="Every category"
              options={(categories.data ?? []).map((category) => ({
                value: category.id,
                label: category.name,
              }))}
            />
          </FilterField>
        ) : null}
        {takes.has("account") ? (
          <FilterField id="report-account" label="Account">
            <SelectControl
              id="report-account"
              value={params.account}
              onChange={(value) => void setParams({ account: value })}
              placeholder={accounts.isPending ? "Loading…" : "Choose an account"}
              options={[...(accounts.data ?? [])]
                .sort((a, b) => a.code.localeCompare(b.code, "en"))
                .map((account) => ({
                  value: account.id,
                  label: `${account.code} · ${account.name}`,
                }))}
            />
          </FilterField>
        ) : null}
        {takes.has("cashAccount") ? (
          <FilterField id="report-cash-account" label="Cash or bank account">
            <SelectControl
              id="report-cash-account"
              value={params.cashAccount}
              onChange={(value) => void setParams({ cashAccount: value })}
              placeholder="Every account"
              noneLabel="Every account"
              options={(cashAccounts.data ?? [])
                .filter((account) =>
                  reportKey === "bank_book" ? account.type === "bank" : account.type !== "bank",
                )
                .map((account) => ({
                  value: account.id,
                  label: `${account.name} (${CASH_ACCOUNT_TYPE_LABELS[account.type].toLowerCase()})`,
                }))}
            />
          </FilterField>
        ) : null}
        {takes.has("supplier") ? (
          <FilterField id="report-supplier" label="Supplier">
            <EntityPicker<SupplierListItemDto>
              id="report-supplier"
              value={null}
              onChange={(value) =>
                void setParams({ supplier: value?.id ?? "", supplierName: value?.name ?? "" })
              }
              search={searchSuppliers}
              getKey={(value) => value.id}
              renderOption={(value) => value.name}
              renderValue={(value) => value.name}
              placeholder={params.supplierName || "Every supplier"}
              queryKey={["suppliers", "picker"]}
            />
          </FilterField>
        ) : null}
        {takes.has("variant") ? (
          <FilterField id="report-variant" label="Product">
            <EntityPicker<CatalogSearchResultDto>
              id="report-variant"
              value={null}
              onChange={(value) =>
                void setParams({
                  variant: value?.variantId ?? "",
                  variantName: value ? searchResultName(value) : "",
                })
              }
              search={searchCatalog}
              onScan={async (code) => (await searchCatalog(code))[0] ?? null}
              getKey={(value) => value.variantId}
              renderOption={(value) => (
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{searchResultName(value)}</span>
                  <span className="font-mono text-xs text-muted-foreground">{value.sku}</span>
                </span>
              )}
              renderValue={(value) => searchResultName(value)}
              placeholder={params.variantName || "Every product"}
              queryKey={["catalog", "search"]}
            />
          </FilterField>
        ) : null}
        {takes.has("cashier") && can("user.view") ? (
          <FilterField id="report-cashier" label="Cashier">
            <EntityPicker<UserListItemDto>
              id="report-cashier"
              value={null}
              onChange={(value) =>
                void setParams({ cashier: value?.id ?? "", cashierName: value?.name ?? "" })
              }
              search={searchUsers}
              getKey={(value) => value.id}
              renderOption={(value) => value.name}
              renderValue={(value) => value.name}
              placeholder={params.cashierName || "Every cashier"}
              queryKey={["users", "picker"]}
            />
          </FilterField>
        ) : null}
      </div>
      <FilterBar
        {...(takes.has("period")
          ? {
              dateRange: {
                from: query.from ?? "",
                to: query.to ?? "",
                onChange: ({ from, to }: { from: string; to: string }) =>
                  void setParams({ from, to }),
              },
            }
          : {})}
        filters={
          takes.has("branch")
            ? [
                {
                  key: "branch",
                  label: "Branch",
                  value: params.branch || "all",
                  options: [
                    { value: "all", label: "Every branch" },
                    ...me.branches.map((entry) => ({
                      value: entry.id,
                      label: `${entry.code} · ${entry.name}`,
                    })),
                  ],
                  onChange: (value) => void setParams({ branch: value === "all" ? "" : value }),
                },
              ]
            : []
        }
        activeCount={
          [
            params.branch,
            params.category,
            params.supplier,
            params.variant,
            params.cashier,
            params.cashAccount,
          ].filter(Boolean).length
        }
        onClear={() =>
          void setParams({
            branch: "",
            category: "",
            supplier: "",
            supplierName: "",
            variant: "",
            variantName: "",
            cashier: "",
            cashierName: "",
            cashAccount: "",
          })
        }
        extra={
          <SavedViewsMenu
            screen={reportScreen(reportKey)}
            current={{ query: params, hiddenColumns: {} }}
            onApply={(view) =>
              void setParams(
                Object.fromEntries(
                  Object.keys(REPORT_PARAMS).map((key) => [key, String(view.query[key] ?? "")]),
                ),
              )
            }
          />
        }
      />
    </div>
  );

  return (
    <ReportLayout<ReportRowDto>
      title={definition.title}
      description={definition.description}
      filters={filters}
      figures={figures}
      columns={columns}
      rows={missing ? [] : data?.rows}
      rowKey={(row) => rowKeys.get(row) ?? ""}
      rowHref={
        data?.rows.some((row) => row.link) ? (row) => linkHref(row.link, passOn) ?? "#" : undefined
      }
      loading={missing === null && report.isPending}
      error={missing === null ? report.error : null}
      onRetry={() => void report.refetch()}
      empty={
        missing
          ? { title: missing, description: "The report runs once it is chosen above." }
          : {
              title: "Nothing in this period",
              description: "Try a longer period or another branch.",
            }
      }
      exportName={`${reportKey}-${query.from ?? params.asOf ?? today}`}
      period={period}
      scope={
        branch
          ? `${branch.code} · ${branch.name}`
          : activeBranch && me.branches.length === 1
            ? `${activeBranch.code} · ${activeBranch.name}`
            : "Every branch"
      }
      notice={
        data?.truncated
          ? {
              title: `Showing ${data.rows.length.toLocaleString("en-US")} of ${data.total.toLocaleString("en-US")} rows`,
              body: "The totals cover every row. Narrow the period or the filters to see them all, or download the file.",
            }
          : null
      }
      actions={
        can("report.export") && data && data.rows.length > 0
          ? [
              {
                label: "Download Excel",
                icon: FileSpreadsheet,
                disabled: downloading,
                onSelect: () => void download("xlsx"),
              },
              {
                label: "Download PDF",
                icon: FileText,
                disabled: downloading,
                onSelect: () => void download("pdf"),
              },
            ]
          : []
      }
    />
  );
}

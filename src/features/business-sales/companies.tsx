"use client";

import {
  BUSINESS_CUSTOMER_STATUS_LABELS,
  BUSINESS_CUSTOMER_STATUSES,
  formatTakaPlain,
  paisa,
  type BusinessCustomerDto,
  type BusinessCustomerStatus,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { Building2, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { useListScreen } from "@/features/settings/list-screen";
import { useActivePriceLists, b2bKeys } from "./api";
import { B2B_ROOT } from "./nav";

export const COMPANY_STATUS_TONES: Readonly<
  Record<BusinessCustomerStatus, "success" | "warning" | "neutral">
> = { active: "success", on_hold: "warning", closed: "neutral" };

export function CompanyStatus({ status }: { status: BusinessCustomerStatus }) {
  return (
    <Badge tone={COMPANY_STATUS_TONES[status]}>{BUSINESS_CUSTOMER_STATUS_LABELS[status]}</Badge>
  );
}

/** What the company owes on its credit account, or a dash with no account. */
function Owes({ company }: { company: BusinessCustomerDto }) {
  if (!company.credit) return <span className="text-muted-foreground">No account</span>;
  return <Money value={paisa(company.credit.balancePaisa)} />;
}

const columns: ColumnDef<BusinessCustomerDto>[] = [
  {
    id: "legalName",
    header: "Company",
    cell: ({ row }) => (
      <span className="flex flex-col gap-0.5">
        <span className="font-medium">{row.original.legalName}</span>
        <span className="text-xs text-muted-foreground">
          <span className="font-mono">{row.original.customer.code}</span> ·{" "}
          {row.original.customer.name}
        </span>
      </span>
    ),
    meta: { label: "Company", sortField: "legalName", csv: (company) => company.legalName },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <CompanyStatus status={row.original.status} />,
    meta: {
      label: "Status",
      csv: (company) => BUSINESS_CUSTOMER_STATUS_LABELS[company.status],
    },
  },
  {
    id: "priceList",
    header: "Price list",
    cell: ({ row }) => row.original.priceList?.name ?? "Shelf prices",
    meta: {
      label: "Price list",
      lowPriority: true,
      csv: (company) => company.priceList?.name ?? "",
    },
  },
  {
    id: "salesRep",
    header: "Sales rep",
    cell: ({ row }) => row.original.salesRep?.name ?? "—",
    meta: { label: "Sales rep", lowPriority: true, csv: (company) => company.salesRep?.name ?? "" },
  },
  {
    id: "terms",
    header: "Terms",
    cell: ({ row }) => termsText(row.original.paymentTermsDays),
    meta: {
      label: "Terms",
      lowPriority: true,
      csv: (company) => String(company.paymentTermsDays),
    },
  },
  {
    id: "owes",
    header: "Owes",
    cell: ({ row }) => <Owes company={row.original} />,
    meta: {
      label: "Owes",
      align: "right",
      csv: (company) => (company.credit ? formatTakaPlain(paisa(company.credit.balancePaisa)) : ""),
    },
  },
];

/** "Cash on delivery" or "15 days". */
export function termsText(days: number): string {
  if (days === 0) return "Cash on delivery";
  return days === 1 ? "1 day" : `${days} days`;
}

/** B2B-01: the companies the shop sells to wholesale. */
export function CompaniesList() {
  const router = useRouter();
  const { can } = useSession();
  const priceLists = useActivePriceLists();
  const screen = useListScreen<BusinessCustomerDto>({
    screen: "b2b.customers",
    path: "/b2b/customers",
    queryKey: (query) => [...b2bKeys.customers, "list", query],
    sort: "legalName",
    filters: { status: "active", priceListId: "" },
  });
  const { state, update } = screen;
  const add = can("business_customer.manage") ? (
    <Button asChild>
      <Link href={`${B2B_ROOT}/customers/new`}>
        <Plus aria-hidden />
        Add company
      </Link>
    </Button>
  ) : undefined;
  return (
    <>
      <PageHeader
        title="Companies"
        description="Shops, restaurants and offices that buy wholesale: their legal details, price list, payment terms, delivery addresses and the people who order online."
        primaryAction={add}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(company) => company.id}
        onOpen={(company) => router.push(`${B2B_ROOT}/customers/${company.id}`)}
        caption="Companies"
        exportName="companies"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search name, code, BIN or phone",
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  { value: "", label: "Any status" },
                  ...BUSINESS_CUSTOMER_STATUSES.map((status) => ({
                    value: status,
                    label: BUSINESS_CUSTOMER_STATUS_LABELS[status],
                  })),
                ],
                onChange: (status) => update({ status }),
              },
              {
                key: "priceListId",
                label: "Price list",
                value: state.filters.priceListId ?? "",
                options: [
                  { value: "", label: "Any price list" },
                  ...(priceLists.data ?? []).map((list) => ({ value: list.id, label: list.name })),
                ],
                onChange: (priceListId) => update({ priceListId }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(company) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 font-medium">{company.legalName}</span>
              <CompanyStatus status={company.status} />
            </div>
            <span className="flex flex-wrap justify-between gap-x-2 text-sm text-muted-foreground">
              <span>
                <span className="font-mono">{company.customer.code}</span> ·{" "}
                {termsText(company.paymentTermsDays)}
              </span>
              <Owes company={company} />
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Building2}
            title={screen.filtered ? "No companies match" : "No business customers yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Add a company to give it wholesale prices, credit terms and online ordering."
            }
            action={screen.filtered ? undefined : add}
          />
        }
      />
    </>
  );
}

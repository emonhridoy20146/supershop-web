"use client";

import { paisa, type CreditItemDto, type CustomerStatementDto } from "@supershop/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ReceiptText } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Field } from "@/components/form/field";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { StatementBody } from "@/features/credit/public-statement";
import { SelectControl } from "@/features/settings/form-controls";
import { PortalList } from "@/features/supplier-portal/pages";
import { api } from "@/lib/api";
import { saveBlob } from "@/lib/download";
import { formatDate } from "@/lib/format";
import { businessKeys, NO_BRANCH, useBusinessList } from "./api";
import { BuyerAllowed } from "./shell";

const INVOICE_VIEWS = [
  { value: "open", label: "Still to pay" },
  { value: "paid", label: "Paid" },
  { value: "all", label: "All invoices" },
] as const;

const ITEM_STATUS_LABELS: Readonly<Record<CreditItemDto["status"], string>> = {
  open: "To pay",
  paid: "Paid",
  written_off: "Written off",
  void: "Void",
};

function InvoiceStatus({ item }: { item: CreditItemDto }) {
  if (item.status === "open" && item.daysOverdue > 0)
    return <Badge tone="destructive">{item.daysOverdue} days overdue</Badge>;
  return (
    <Badge tone={item.status === "paid" ? "success" : "neutral"}>
      {ITEM_STATUS_LABELS[item.status]}
    </Badge>
  );
}

/** B2B-05: the company's tax invoices on credit, with what is still to pay. */
export function PortalInvoices() {
  return (
    <>
      <PageHeader
        title="Invoices"
        description="Tax invoices raised with each delivery, on your company's credit terms."
      />
      <BuyerAllowed allowed={(can) => can.finance}>
        <InvoiceList />
      </BuyerAllowed>
    </>
  );
}

function InvoiceList() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<string>("open");
  const query = useBusinessList<CreditItemDto>("invoices", { page, status, sort: "dueDate" });
  return (
    <div className="flex flex-col gap-3">
      <div className="w-full sm:w-56">
        <Field id="invoice-view" label="Show">
          <SelectControl
            id="invoice-view"
            value={status}
            onChange={(next) => {
              setStatus(next);
              setPage(1);
            }}
            placeholder="Choose invoices"
            options={INVOICE_VIEWS.map((view) => ({ value: view.value, label: view.label }))}
          />
        </Field>
      </div>
      <PortalList
        caption="Invoices"
        query={query}
        page={page}
        onPage={setPage}
        href={() => null}
        columns={[
          {
            header: "Invoice",
            cell: (item) => <span className="font-mono">{item.reference}</span>,
          },
          { header: "Date", cell: (item) => formatDate(item.businessDate) },
          { header: "Due", cell: (item) => formatDate(item.dueDate) },
          { header: "Status", cell: (item) => <InvoiceStatus item={item} /> },
          {
            header: "Amount",
            align: "right",
            cell: (item) => <Money value={paisa(item.amountPaisa)} />,
          },
          {
            header: "To pay",
            align: "right",
            cell: (item) => <Money value={paisa(item.outstandingPaisa)} />,
          },
        ]}
        card={(item) => (
          <>
            <span className="flex items-start justify-between gap-2">
              <span className="font-mono">{item.reference}</span>
              <InvoiceStatus item={item} />
            </span>
            <span className="flex justify-between text-sm text-muted-foreground">
              Due {formatDate(item.dueDate)}
              <span>
                To pay <Money value={paisa(item.outstandingPaisa)} />
              </span>
            </span>
          </>
        )}
        empty={{
          icon: ReceiptText,
          title: status === "open" ? "Nothing to pay" : "No invoices",
          description:
            status === "open"
              ? "Every invoice is paid. New ones come with each delivery."
              : "Invoices come with each delivery from the shop.",
        }}
      />
    </div>
  );
}

/** B2B-05: the company's statement for a period, with what is open and its age, and a PDF. */
export function PortalStatement() {
  return (
    <>
      <PageHeader
        title="Statement"
        description="What your company bought on credit and paid, with the balance and what is overdue."
      />
      <BuyerAllowed allowed={(can) => can.finance}>
        <StatementView />
      </BuyerAllowed>
    </>
  );
}

function StatementView() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const range = { ...(from ? { from } : {}), ...(to ? { to } : {}) };
  const statement = useQuery({
    queryKey: [...businessKeys.all, "statement", range],
    queryFn: () =>
      api.get<CustomerStatementDto>("/business-portal/statement", { ...NO_BRANCH, query: range }),
  });
  const pdf = useMutation({
    mutationFn: () =>
      api.download("/business-portal/statement.pdf", "statement.pdf", {
        ...NO_BRANCH,
        query: range,
      }),
    onSuccess: ({ blob, fileName }) => saveBlob(fileName, blob),
    onError: () => toast.error("The PDF could not be made. Try again."),
  });
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-3">
        <Field id="statement-from" label="From">
          <Input
            id="statement-from"
            type="date"
            value={from}
            max={to || undefined}
            onChange={(event) => setFrom(event.target.value)}
          />
        </Field>
        <Field id="statement-to" label="To">
          <Input
            id="statement-to"
            type="date"
            value={to}
            min={from || undefined}
            onChange={(event) => setTo(event.target.value)}
          />
        </Field>
      </div>
      {statement.isPending ? <PageSkeleton rows={6} /> : null}
      {statement.isError ? (
        <ErrorState error={statement.error} onRetry={() => void statement.refetch()} />
      ) : null}
      {statement.data ? (
        <StatementBody
          data={statement.data}
          onPdf={() => pdf.mutate()}
          pdfPending={pdf.isPending}
          titleAs="h2"
        />
      ) : null}
    </div>
  );
}

"use client";

import {
  formatBDT,
  formatBdPhone,
  paisa,
  TICKET_PRIORITY_LABELS,
  TICKET_STATUS_LABELS,
  type CatalogSearchResultDto,
  type CustomerDto,
  type ExpenseDto,
  type OrderDto,
  type SaleDto,
  type TicketDto,
  type TicketPriority,
  type TicketStatus,
} from "@supershop/shared";
import { useEffect, useState } from "react";
import { EntityPicker } from "@/components/entity-picker";
import { Badge } from "@/components/ui/badge";
import { searchCatalog } from "@/features/suppliers/api";
import { api } from "@/lib/api";
import { slaClocks, TICKET_PRIORITY_TONES, TICKET_STATUS_TONES, type Ref } from "./ticket-model";

/** Pieces the service desk screens share: badges, the ticking clock, and the pickers. */

const MS_PER_MINUTE = 60_000;
const PICKER_SIZE = 20;

/** The time now, moved on every minute so SLA clocks count down while the screen is open. */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), MS_PER_MINUTE);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

export function TicketStatusBadge({ status }: { status: TicketStatus }) {
  return <Badge tone={TICKET_STATUS_TONES[status]}>{TICKET_STATUS_LABELS[status]}</Badge>;
}

export function PriorityBadge({ priority }: { priority: TicketPriority }) {
  return <Badge tone={TICKET_PRIORITY_TONES[priority]}>{TICKET_PRIORITY_LABELS[priority]}</Badge>;
}

/** SVC-02: the ticket's first-reply and resolution clocks. */
export function SlaBadges({ ticket, now }: { ticket: TicketDto; now: number }) {
  return (
    <span className="flex flex-wrap gap-1">
      {slaClocks(ticket, now).map((clock) => (
        <Badge key={clock.key} tone={clock.tone}>
          {clock.label}
        </Badge>
      ))}
    </span>
  );
}

const customerLabel = (customer: CustomerDto): string =>
  customer.phone ? `${customer.name} · ${formatBdPhone(customer.phone)}` : customer.name;

const searchCustomers = async (q: string): Promise<Ref[]> =>
  (
    await api.list<CustomerDto>("/customers", {
      query: { q, status: "active", pageSize: PICKER_SIZE },
    })
  ).data.map((customer) => ({ id: customer.id, label: customerLabel(customer) }));

const searchSales = async (q: string): Promise<Ref[]> =>
  (
    await api.list<SaleDto>("/sales", { query: { q, pageSize: PICKER_SIZE }, branchId: null })
  ).data.map((sale) => ({ id: sale.id, label: sale.invoiceNo }));

const searchOrders = async (q: string): Promise<Ref[]> =>
  (await api.list<OrderDto>("/orders", { query: { q, pageSize: PICKER_SIZE } })).data.map(
    (order) => ({ id: order.id, label: order.number }),
  );

const searchProducts = async (q: string): Promise<Ref[]> =>
  (await searchCatalog(q)).map((item: CatalogSearchResultDto) => ({
    id: item.variantId,
    label: [item.productName, item.variantName, "·", item.sku].filter(Boolean).join(" "),
  }));

const searchTickets = async (q: string): Promise<Ref[]> =>
  (
    await api.list<TicketDto>("/tickets", { query: { q, pageSize: PICKER_SIZE }, branchId: null })
  ).data.map((ticket) => ({ id: ticket.id, label: `${ticket.number} · ${ticket.subject}` }));

const searchExpenses = async (q: string): Promise<Ref[]> =>
  (
    await api.list<ExpenseDto>("/expenses", { query: { q, pageSize: PICKER_SIZE }, branchId: null })
  ).data.map((expense) => ({
    id: expense.id,
    label: `${expense.number} · ${expense.category.name} · ${formatBDT(paisa(expense.amountPaisa))}`,
  }));

const SEARCHES = {
  customer: { search: searchCustomers, placeholder: "Search name or phone", key: "customers" },
  sale: { search: searchSales, placeholder: "Search invoice number", key: "sales" },
  order: { search: searchOrders, placeholder: "Search order number", key: "orders" },
  product: { search: searchProducts, placeholder: "Search name, SKU or barcode", key: "catalog" },
  ticket: { search: searchTickets, placeholder: "Search ticket number or subject", key: "tickets" },
  expense: { search: searchExpenses, placeholder: "Search expense number", key: "expenses" },
} as const;

/** A customer, sale, order or product, found by typing. */
export function RefPicker({
  id,
  kind,
  value,
  onChange,
  invalid,
}: {
  id: string;
  kind: keyof typeof SEARCHES;
  value: Ref | null;
  onChange: (value: Ref | null) => void;
  invalid?: boolean;
}) {
  const { search, placeholder, key } = SEARCHES[kind];
  return (
    <EntityPicker<Ref>
      id={id}
      value={value}
      onChange={onChange}
      search={search}
      getKey={(ref) => ref.id}
      renderOption={(ref) => ref.label}
      renderValue={(ref) => ref.label}
      placeholder={placeholder}
      queryKey={["service", "pick", key]}
      invalid={invalid}
    />
  );
}

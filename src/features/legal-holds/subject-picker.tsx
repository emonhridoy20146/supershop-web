"use client";

import type {
  ConsumerCaseDto,
  CustomerDto,
  GoodsReceiptListItemDto,
  JournalEntryDto,
  LegalHoldDocumentType,
  OrderDto,
  PurchaseOrderListItemDto,
  SaleDto,
  SaleReturnDto,
  SupplierInvoiceDto,
  SupplierListItemDto,
  TicketDto,
  UserDirectoryEntryDto,
  UserListItemDto,
} from "@supershop/shared";
import { EntityPicker } from "@/components/entity-picker";
import { useSession } from "@/features/auth/session";
import { api } from "@/lib/api";

/** Records offered by a picker at a time. */
const PICK_SIZE = 20;

export interface SubjectRef {
  readonly id: string;
  readonly label: string;
}

type Search = (q: string) => Promise<SubjectRef[]>;

/** Every branch's records: a hold is not about the branch picked in the top bar. */
const listAll = async <T,>(path: string, q: string, query: Record<string, string> = {}) =>
  (await api.list<T>(path, { query: { q, pageSize: PICK_SIZE, ...query }, branchId: null })).data;

/** Drafts have no number yet and are not records anyone holds. */
const numbered = <T extends { id: string; number: string | null }>(rows: readonly T[]) =>
  rows.flatMap((row) => (row.number ? [{ id: row.id, label: row.number }] : []));

const DOCUMENT_SEARCHES: Readonly<
  Record<LegalHoldDocumentType, { search: Search; placeholder: string }>
> = {
  sale: {
    search: async (q) =>
      (await listAll<SaleDto>("/sales", q)).map((sale) => ({ id: sale.id, label: sale.invoiceNo })),
    placeholder: "Search invoice number",
  },
  sale_return: {
    search: async (q) => numbered(await listAll<SaleReturnDto>("/sale-returns", q)),
    placeholder: "Search return number",
  },
  order: {
    search: async (q) => numbered(await listAll<OrderDto>("/orders", q)),
    placeholder: "Search order number",
  },
  purchase_order: {
    search: async (q) => numbered(await listAll<PurchaseOrderListItemDto>("/purchase-orders", q)),
    placeholder: "Search order number or supplier",
  },
  goods_receipt: {
    search: async (q) => numbered(await listAll<GoodsReceiptListItemDto>("/goods-receipts", q)),
    placeholder: "Search receipt number or supplier",
  },
  supplier_invoice: {
    search: async (q) =>
      (await listAll<SupplierInvoiceDto>("/supplier-invoices", q)).map((invoice) => ({
        id: invoice.id,
        label: `${invoice.invoiceNo} · ${invoice.supplier.name}`,
      })),
    placeholder: "Search invoice number or supplier",
  },
  journal_entry: {
    search: async (q) => numbered(await listAll<JournalEntryDto>("/journal-entries", q)),
    placeholder: "Search journal number",
  },
  ticket: {
    search: async (q) =>
      (await listAll<TicketDto>("/tickets", q)).map((ticket) => ({
        id: ticket.id,
        label: `${ticket.number} · ${ticket.subject}`,
      })),
    placeholder: "Search ticket number or subject",
  },
  consumer_case: {
    search: async (q) =>
      (await listAll<ConsumerCaseDto>("/consumer-cases", q)).map((item) => ({
        id: item.id,
        label: `${item.referenceNo} · ${item.complainantName}`,
      })),
    placeholder: "Search case reference or complainant",
  },
};

const searchCustomers: Search = async (q) =>
  (await listAll<CustomerDto>("/customers", q, { status: "all" })).map((customer) => ({
    id: customer.id,
    label: `${customer.code} · ${customer.name}`,
  }));

const searchSuppliers: Search = async (q) =>
  (await listAll<SupplierListItemDto>("/suppliers", q, { status: "all" })).map((supplier) => ({
    id: supplier.id,
    label: `${supplier.code} · ${supplier.name}`,
  }));

/** Staff who have left are held too: user managers see everyone, others their colleagues. */
const searchUsers: Search = async (q) =>
  (await listAll<UserListItemDto>("/users", q, { status: "all" })).map((user) => ({
    id: user.id,
    label: user.username ? `${user.name} · ${user.username}` : user.name,
  }));

const searchColleagues: Search = async (q) =>
  (await listAll<UserDirectoryEntryDto>("/users/directory", q)).map((user) => ({
    id: user.id,
    label: user.username ? `${user.name} · ${user.username}` : user.name,
  }));

export type PickedKind = "customer" | "user" | "supplier" | LegalHoldDocumentType;

/** One customer, staff member, supplier or document, found by typing. */
export function SubjectPicker({
  id,
  kind,
  value,
  onChange,
  invalid,
}: {
  id: string;
  kind: PickedKind;
  value: SubjectRef | null;
  onChange: (value: SubjectRef | null) => void;
  invalid?: boolean;
}) {
  const { can } = useSession();
  const picked =
    kind === "customer"
      ? { search: searchCustomers, placeholder: "Search code, name or phone" }
      : kind === "supplier"
        ? { search: searchSuppliers, placeholder: "Search code or name" }
        : kind === "user"
          ? {
              search: can("user.view") ? searchUsers : searchColleagues,
              placeholder: "Search name or username",
            }
          : DOCUMENT_SEARCHES[kind];
  return (
    <EntityPicker<SubjectRef>
      id={id}
      value={value}
      onChange={onChange}
      search={picked.search}
      getKey={(ref) => ref.id}
      renderOption={(ref) => ref.label}
      renderValue={(ref) => ref.label}
      placeholder={picked.placeholder}
      queryKey={["legal-holds", "pick", kind]}
      invalid={invalid}
    />
  );
}

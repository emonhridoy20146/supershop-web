import {
  PosDataError,
  type PosDataSource,
  type PosSession,
  type PosTerminal,
} from "@supershop/pos-ui";
import type {
  CashMovementDto,
  CustomerDto,
  HeldCartDto,
  OverrideDto,
  PosCatalogDto,
  PricingCoupon,
  PricingCustomer,
  ReceiptDto,
  ReceiptLinkDto,
  SaleDto,
  SaleReturnDto,
  ShiftDto,
  ShiftReportDto,
  TerminalDto,
} from "@supershop/shared";
import { api, ApiError } from "@/lib/api";

/** The API's refusals as the POS understands them: message, business rule, details. */
function wrap<T>(call: Promise<T>): Promise<T> {
  return call.catch((error: unknown) => {
    if (error instanceof ApiError)
      throw new PosDataError(error.message, error.rule ?? null, error.details, error.status);
    throw error;
  });
}

/** null for a 404, the value otherwise. */
function orNull<T>(call: Promise<T>): Promise<T | null> {
  return call.catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  });
}

/** The counter this browser was set up as (05 §9): kept per branch on the device. */
export function rememberedTerminalKey(branchId: string): string {
  return `supershop.pos.counter:${branchId}`;
}

function rememberedTerminal(branchId: string): PosTerminal | null {
  try {
    const raw = window.localStorage.getItem(rememberedTerminalKey(branchId));
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<PosTerminal>;
    return typeof value.id === "string" && typeof value.code === "string"
      ? {
          id: value.id,
          code: value.code,
          name: typeof value.name === "string" ? value.name : value.code,
        }
      : null;
  } catch {
    return null;
  }
}

/** The web POS's data: every call goes to the API (D-019, D-084). */
export function createApiDataSource(session: PosSession): PosDataSource {
  const branchId = session.branch.id;
  return {
    mode: "online",
    session,

    async loadCatalog(version) {
      const catalog = await wrap(api.get<PosCatalogDto>("/pos/catalog"));
      return catalog.version === version ? null : catalog;
    },
    findCoupon: (code, customerId) =>
      wrap(
        orNull(
          api.get<PricingCoupon>(`/pos/coupons/${encodeURIComponent(code)}`, {
            query: customerId ? { customerId } : {},
          }),
        ),
      ),

    lookupCustomer: (query) =>
      wrap(orNull(api.get<CustomerDto>("/customers/lookup", { query: { ...query } }))),
    getCustomer: (id) => wrap(api.get<CustomerDto>(`/customers/${id}`)),
    pricingCustomer: (id) =>
      wrap(api.get<PricingCustomer & { storeCreditPaisa: number }>(`/pos/customers/${id}`)),
    createCustomer: (body) => wrap(api.post<CustomerDto>("/customers", body)),

    createSale: (body) => wrap(api.post<SaleDto>("/sales", body)),
    async findSale(invoiceNo) {
      const found = await wrap(
        api.list<SaleDto>("/sales", { query: { q: invoiceNo, pageSize: 5 }, branchId: null }),
      );
      return found.data.find((sale) => sale.invoiceNo === invoiceNo) ?? null;
    },
    createReturn: (saleId, body) => wrap(api.post<SaleReturnDto>(`/sales/${saleId}/returns`, body)),
    voidSale: (saleId, body) => wrap(api.post<SaleDto>(`/sales/${saleId}/void`, body)),
    receipt: (saleId) => wrap(api.get<ReceiptDto>(`/sales/${saleId}/receipt`)),
    reprint: (saleId) => wrap(api.post<ReceiptDto>(`/sales/${saleId}/reprint`)),
    receiptLink: (saleId) => wrap(api.post<ReceiptLinkDto>(`/sales/${saleId}/receipt-link`, {})),

    listHeld: () => wrap(api.get<HeldCartDto[]>("/held-carts")),
    hold: (body) => wrap(api.post<HeldCartDto>("/held-carts", body)),
    recall: (id) => wrap(api.post<HeldCartDto>(`/held-carts/${id}/recall`)),
    discardHeld: (id) => wrap(api.delete<unknown>(`/held-carts/${id}`)).then(() => undefined),

    async terminals() {
      // Managers see the branch's web counters; a cashier gets the counter this browser was set
      // up as, since listing terminals needs `terminal.view`.
      if (!session.can("terminal.view")) {
        const remembered = rememberedTerminal(branchId);
        return remembered ? [remembered] : [];
      }
      const list = await wrap(
        api.list<TerminalDto>("/terminals", {
          query: { branchId, status: "active", pageSize: 100 },
        }),
      );
      return list.data
        .filter((terminal) => terminal.type === "web")
        .map((terminal) => ({ id: terminal.id, code: terminal.code, name: terminal.name }));
    },
    currentShift: () => wrap(api.get<ShiftDto | null>("/shifts/current")),
    async openShift(body) {
      const shift = await wrap(api.post<ShiftDto>("/shifts", body));
      try {
        window.localStorage.setItem(
          rememberedTerminalKey(branchId),
          JSON.stringify({
            id: shift.terminal.id,
            code: shift.terminal.code,
            name: shift.terminal.name,
          }),
        );
      } catch {
        // Remembering the counter is a convenience.
      }
      return shift;
    },
    cashMovement: (shiftId, body) =>
      wrap(api.post<CashMovementDto>(`/shifts/${shiftId}/cash-movements`, body)),
    xReport: (shiftId) => wrap(api.get<ShiftReportDto>(`/shifts/${shiftId}/x-report`)),
    closeShift: (shiftId, body) => wrap(api.post<ShiftReportDto>(`/shifts/${shiftId}/close`, body)),

    approvers: (type) =>
      wrap(api.get<{ id: string; name: string }[]>("/overrides/approvers", { query: { type } })),
    approve: (body) => wrap(api.post<OverrideDto>("/overrides", body)),
  };
}

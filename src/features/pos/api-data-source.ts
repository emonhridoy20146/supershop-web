import {
  isUnreachable,
  posPrescriptionOf,
  PosDataError,
  type PosDataSource,
  type QueuedBill,
  type PosSession,
  type PosTerminal,
} from "@supershop/pos-ui";
import type {
  CashMovementDto,
  CustomerDto,
  DisplayScheduleDto,
  GiftCardDto,
  HeldCartDto,
  OverrideDto,
  PaymentIntentDto,
  PosCatalogDto,
  PricingCoupon,
  PricingCustomer,
  ReceiptDto,
  EReceiptDto,
  ReceiptCaptureDto,
  ReceiptLinkDto,
  RecordDisplayPlaysResultDto,
  SaleDto,
  SaleReturnDto,
  ShiftDto,
  ShiftReportDto,
  PosTerminalDto,
  PrescriptionDto,
} from "@supershop/shared";
import { api, ApiError } from "@/lib/api";
import type { OfflineOutbox } from "./offline-outbox";

/** Open prescriptions offered at the counter per search. */
const PRESCRIPTION_PAGE = 20;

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
export function createApiDataSource(session: PosSession, outbox?: OfflineOutbox): PosDataSource {
  const branchId = session.branch.id;
  /** Every call also tells the outbox whether the server can be reached (POS-28). */
  const call = <T>(request: Promise<T>): Promise<T> =>
    wrap(request).then(
      (value) => {
        outbox?.setOnline(true);
        return value;
      },
      (error: unknown) => {
        if (isUnreachable(error)) outbox?.setOnline(false);
        throw error;
      },
    );
  const remember = (receipt: ReceiptDto) => {
    outbox?.rememberReceipt(receipt);
    return receipt;
  };
  return {
    mode: "online",
    session,
    ...(outbox ? { offline: outbox } : {}),

    async loadCatalog(version) {
      const catalog = await call(api.get<PosCatalogDto>("/pos/catalog"));
      return catalog.version === version ? null : catalog;
    },
    findCoupon: (code, customerId) =>
      call(
        orNull(
          api.get<PricingCoupon>(`/pos/coupons/${encodeURIComponent(code)}`, {
            query: customerId ? { customerId } : {},
          }),
        ),
      ),

    lookupCustomer: (query) =>
      call(orNull(api.get<CustomerDto>("/customers/lookup", { query: { ...query } }))),
    getCustomer: (id) => call(api.get<CustomerDto>(`/customers/${id}`)),
    pricingCustomer: (id) =>
      call(api.get<PricingCustomer & { storeCreditPaisa: number }>(`/pos/customers/${id}`)),
    createCustomer: (body) => call(api.post<CustomerDto>("/customers", body)),
    enrolLoyalty: (customerId, body) =>
      call(api.post<CustomerDto>(`/customers/${customerId}/loyalty-enrolment`, body)),

    async giftCardBalance(code) {
      const card = await call(api.post<GiftCardDto>("/gift-cards/lookup", { code }));
      return {
        maskedCode: card.maskedCode,
        status: card.status,
        balancePaisa: card.balancePaisa,
        expiresOn: card.expiresOn,
      };
    },

    banglaQr: {
      create: (request) => call(api.post<PaymentIntentDto>("/online-payments/intents/qr", request)),
      get: (id) => call(api.get<PaymentIntentDto>(`/online-payments/intents/${id}`)),
      confirm: (id, transactionId) =>
        call(
          api.post<PaymentIntentDto>(`/online-payments/intents/${id}/confirm`, { transactionId }),
        ),
      async cancel(id) {
        await call(
          api.post<PaymentIntentDto>(`/online-payments/intents/${id}/cancel`, {
            reason: "Cancelled at the counter",
          }),
        );
      },
    },

    async openPrescriptions({ q, customerId }) {
      const page = (extra: Record<string, string>) =>
        call(
          api.list<PrescriptionDto>("/pharmacy/prescriptions", {
            query: {
              branchId,
              status: "open",
              pageSize: PRESCRIPTION_PAGE,
              ...(q ? { q } : {}),
              ...extra,
            },
          }),
        );
      const [mine, all] = await Promise.all([
        customerId ? page({ customerId }) : Promise.resolve(null),
        page({}),
      ]);
      const rows = [...(mine?.data ?? []), ...all.data];
      return rows
        .filter((row, index) => rows.findIndex((other) => other.id === row.id) === index)
        .map(posPrescriptionOf);
    },
    createSale: (body) => call(api.post<SaleDto>("/sales", body)),
    async findSale(invoiceNo) {
      const found = await call(
        api.list<SaleDto>("/sales", { query: { q: invoiceNo, pageSize: 5 }, branchId: null }),
      );
      return found.data.find((sale) => sale.invoiceNo === invoiceNo) ?? null;
    },
    createReturn: (saleId, body) => call(api.post<SaleReturnDto>(`/sales/${saleId}/returns`, body)),
    voidSale: (saleId, body) => call(api.post<SaleDto>(`/sales/${saleId}/void`, body)),
    receipt: (saleId) => call(api.get<ReceiptDto>(`/sales/${saleId}/receipt`)).then(remember),
    reprint: (saleId) => call(api.post<ReceiptDto>(`/sales/${saleId}/reprint`)).then(remember),
    receiptLink: (saleId, smsTo) =>
      call(api.post<ReceiptLinkDto>(`/sales/${saleId}/receipt-link`, smsTo ? { smsTo } : {})),

    eReceipts: {
      send: (saleId, request) => call(api.post<EReceiptDto>(`/sales/${saleId}/e-receipt`, request)),
      createCapture: async (id) => {
        const capture = await call(api.post<ReceiptCaptureDto>("/pos/receipt-captures", { id }));
        return {
          capture,
          // The web serves the QR page at /rc/<token> (/c/ is the storefront's categories).
          url: capture.token
            ? new URL(`/rc/${capture.token}`, window.location.origin).toString()
            : null,
        };
      },
      getCapture: (id) => call(api.get<ReceiptCaptureDto>(`/pos/receipt-captures/${id}`)),
    },

    displayAds: {
      schedule: () => call(api.get<DisplayScheduleDto>("/pos/display-schedule")),
      recordPlays: (plays) =>
        call(api.post<RecordDisplayPlaysResultDto>("/pos/display-plays", { plays })),
    },

    listHeld: () => call(api.get<HeldCartDto[]>("/held-carts")),
    hold: (body) => call(api.post<HeldCartDto>("/held-carts", body)),
    recall: (id) => call(api.post<HeldCartDto>(`/held-carts/${id}/recall`)),
    discardHeld: (id) => call(api.delete<unknown>(`/held-carts/${id}`)).then(() => undefined),

    async terminals() {
      // GET /pos/terminals needs only `pos.access` (D-086); a web POS opens on web counters.
      const list = await call(api.get<PosTerminalDto[]>("/pos/terminals"));
      const web = list.filter((terminal) => terminal.type === "web");
      const remembered = rememberedTerminal(branchId);
      return web.sort((a, b) => (a.id === remembered?.id ? -1 : b.id === remembered?.id ? 1 : 0));
    },
    currentShift: () => call(api.get<ShiftDto | null>("/shifts/current")),
    async openShift(body) {
      const shift = await call(api.post<ShiftDto>("/shifts", body));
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
      call(api.post<CashMovementDto>(`/shifts/${shiftId}/cash-movements`, body)),
    xReport: (shiftId) => call(api.get<ShiftReportDto>(`/shifts/${shiftId}/x-report`)),
    closeShift: (shiftId, body) => call(api.post<ShiftReportDto>(`/shifts/${shiftId}/close`, body)),

    recordEvents: (body) => call(api.post<unknown>("/pos/events", body)).then(() => undefined),
    approvers: (type) =>
      call(api.get<{ id: string; name: string }[]>("/overrides/approvers", { query: { type } })),
    approve: (body) => call(api.post<OverrideDto>("/overrides", body)),
  };
}

/** Sends one offline bill (POS-28): the server prices it at its time and issues its number. */
export function uploadOfflineBill(bill: QueuedBill): Promise<SaleDto> {
  return wrap(api.post<SaleDto>("/sales", bill.body, { branchId: bill.branchId }));
}

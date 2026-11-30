import type {
  CashMovementBody,
  CashMovementDto,
  CloseShiftBody,
  CreateCustomerBody,
  CreateOverrideBody,
  CreateSaleBody,
  CreateSaleReturnBody,
  CustomerDto,
  HeldCartDto,
  HoldCartBody,
  OpenShiftBody,
  OverrideDto,
  OverrideType,
  PosCatalogDto,
  PricingCoupon,
  PricingCustomer,
  RecordPosEventsBody,
  ReceiptDto,
  ReceiptLinkDto,
  SaleDto,
  SaleReturnDto,
  ShiftDto,
  ShiftReportDto,
  VoidSaleBody,
} from "@supershop/shared";

/** Who is selling, where. */
export interface PosSession {
  readonly user: { readonly id: string; readonly name: string };
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  /** What the user may do at the counter (permission keys). */
  readonly can: (permission: string) => boolean;
}

/** A counter the cashier can open a shift on. */
export interface PosTerminal {
  readonly id: string;
  readonly code: string;
  readonly name: string;
}

/** The customer on the bill: what the counter shows and what the engine prices with. */
export interface PosCustomer {
  readonly id: string;
  readonly code: string;
  /** Masked for a cashier without `customer.view_details` (D-083). */
  readonly name: string;
  readonly phone: string | null;
  readonly groupName: string | null;
  readonly pricing: PricingCustomer;
  readonly storeCreditPaisa: number;
}

/**
 * Everything the POS screens need from outside (D-019). The web backs it with the API; the
 * desktop POS with its local database and sync queue. Every method rejects with an `Error`
 * whose message can be shown to the cashier; `PosDataError` adds the business rule.
 */
export interface PosDataSource {
  /** "online": every call reaches the server; "offline": the desktop's local store. */
  readonly mode: "online" | "offline";
  readonly session: PosSession;

  /** The branch's sellable catalog and promotions; null when `version` is still current. */
  loadCatalog(version: string | null): Promise<PosCatalogDto | null>;
  findCoupon(code: string, customerId: string | null): Promise<PricingCoupon | null>;

  /** By exact phone (`01XXXXXXXXX`) or customer code; null when nobody matches. */
  lookupCustomer(query: { phone?: string; code?: string }): Promise<CustomerDto | null>;
  /** A customer by id (masked for a cashier without `customer.view_details`, D-083). */
  getCustomer(customerId: string): Promise<CustomerDto>;
  /** Points, credit and prices of a customer, for pricing the bill. */
  pricingCustomer(customerId: string): Promise<PricingCustomer & { storeCreditPaisa: number }>;
  createCustomer(body: CreateCustomerBody): Promise<CustomerDto>;

  createSale(body: CreateSaleBody): Promise<SaleDto>;
  /** A sale by invoice number (the receipt barcode); null when not found. */
  findSale(invoiceNo: string): Promise<SaleDto | null>;
  createReturn(saleId: string, body: CreateSaleReturnBody): Promise<SaleReturnDto>;
  voidSale(saleId: string, body: VoidSaleBody): Promise<SaleDto>;
  receipt(saleId: string): Promise<ReceiptDto>;
  reprint(saleId: string): Promise<ReceiptDto>;
  receiptLink(saleId: string): Promise<ReceiptLinkDto>;

  listHeld(): Promise<HeldCartDto[]>;
  hold(body: HoldCartBody): Promise<HeldCartDto>;
  /** Takes the bill off the held list and returns it. */
  recall(id: string): Promise<HeldCartDto>;
  discardHeld(id: string): Promise<void>;

  terminals(): Promise<PosTerminal[]>;
  /** The cashier's open shift, or null. */
  currentShift(): Promise<ShiftDto | null>;
  openShift(body: OpenShiftBody): Promise<ShiftDto>;
  cashMovement(shiftId: string, body: CashMovementBody): Promise<CashMovementDto>;
  xReport(shiftId: string): Promise<ShiftReportDto>;
  closeShift(shiftId: string, body: CloseShiftBody): Promise<ShiftReportDto>;

  /** Lines removed and bills cancelled before payment (POS-02, POS-21). */
  recordEvents(body: RecordPosEventsBody): Promise<void>;

  /** People who may approve this kind of action at the branch (they have a PIN). */
  approvers(type: OverrideType): Promise<{ id: string; name: string }[]>;
  approve(body: CreateOverrideBody): Promise<OverrideDto>;
}

/** An error from the data source; `rule` and `details` come from a refused business rule. */
export class PosDataError extends Error {
  constructor(
    message: string,
    readonly rule: string | null = null,
    readonly details: unknown = null,
    readonly status: number = 0,
  ) {
    super(message);
    this.name = "PosDataError";
  }
}

import type {
  Guardian,
  CashMovementBody,
  CashMovementDto,
  CloseShiftBody,
  CreateCustomerBody,
  CreateOverrideBody,
  CreateSaleBody,
  CreateSaleReturnBody,
  CustomerDto,
  DisplayScheduleDto,
  EReceiptDto,
  GiftCardBalanceDto,
  HeldCartDto,
  HoldCartBody,
  OpenShiftBody,
  OverrideDto,
  OverrideType,
  PaymentIntentDto,
  PosCatalogDto,
  PricingCoupon,
  PricingCustomer,
  ReceiptCaptureDto,
  RecordPosEventsBody,
  ReceiptDto,
  ReceiptLinkDto,
  RecordDisplayPlaysResultDto,
  SaleDto,
  SaleReturnDto,
  ShiftDto,
  ShiftReportDto,
  VoidSaleBody,
} from "@supershop/shared";
import type { DisplayPlay } from "./display-ads";
import type { PosPrescription } from "./pharmacy-model";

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
  /** CUS-07, CUS-13 (D-200): enrols an existing customer in loyalty; a minor needs the guardian. */
  enrolLoyalty(
    customerId: string,
    body: { readonly id: string; readonly guardian: Guardian | null },
  ): Promise<CustomerDto>;

  /**
   * 7.X1: open prescriptions at the branch the bill's prescription-only medicines can be sold
   * against — the customer's first; `q` matches patient, doctor or BMDC number.
   */
  openPrescriptions(query: { q?: string; customerId?: string | null }): Promise<PosPrescription[]>;

  /**
   * POS-23 (7.7): a gift card's status and balance by its 16-digit number, before it is taken as
   * a payment. Needs the server (the desktop POS answers only while online).
   */
  giftCardBalance(code: string): Promise<GiftCardBalanceDto>;

  /**
   * POS-25 (D-170): dynamic Bangla QR codes of an amount, paid through the acquirer. Only while
   * the server can be reached; the desktop POS leaves it out (its Bangla QR stays the static code).
   */
  readonly banglaQr?: PosQrPayments;

  createSale(body: CreateSaleBody): Promise<SaleDto>;
  /** A sale by invoice number (the receipt barcode); null when not found. */
  findSale(invoiceNo: string): Promise<SaleDto | null>;
  createReturn(saleId: string, body: CreateSaleReturnBody): Promise<SaleReturnDto>;
  voidSale(saleId: string, body: VoidSaleBody): Promise<SaleDto>;
  receipt(saleId: string): Promise<ReceiptDto>;
  reprint(saleId: string): Promise<ReceiptDto>;
  /** A link to the online receipt; with `smsTo` also sent to that mobile by SMS (POS-08). */
  receiptLink(saleId: string, smsTo?: string): Promise<ReceiptLinkDto>;

  /**
   * POS-33 (D-195): the receipt link by WhatsApp, e-mail or SMS, and the customer display's QR
   * where the customer leaves a number or address. Only while the server can be reached; the
   * desktop POS leaves it out and keeps the SMS link (`receiptLink`).
   */
  readonly eReceipts?: PosEReceipts;

  /**
   * CFD-09 (D-196): the branch's customer-display ad playlists, and the proof-of-play upload.
   * Left out where the counter has no ads.
   */
  readonly displayAds?: PosDisplayAds;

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

  /**
   * POS-28: where a web counter keeps bills while the server cannot be reached, and uploads
   * them when it can. The desktop POS has its own local store and leaves this out.
   */
  readonly offline?: PosOfflineQueue;

  /**
   * docs/08 §7 (desktop): the bill on the screen, saved as it changes and given back after a
   * crash or power cut. Left out by the web.
   */
  readonly autosave?: PosCartAutosave;
  /**
   * INT-10 (D-254): the bank's card terminal on the counter's ECR link (desktop). Left out by the
   * web, where the cashier types the approval code from the terminal's slip.
   */
  readonly cardTerminal?: PosCardTerminal;
}

export interface PosCardTerminal {
  /** Whether one is set up on this counter now. */
  configured(): Promise<boolean>;
  /**
   * POS-34: reads the card first (BIN and last 4), so its card offer is priced before the
   * charge. Terminals without the step leave it out.
   */
  readCard?(): Promise<{ readonly cardBin: string | null; readonly last4: string | null }>;
  /** Sends the amount to the terminal; resolves when the customer's card was approved. */
  charge(request: { amountPaisa: number; saleId: string }): Promise<{
    readonly approvalCode: string;
    readonly cardBin: string | null;
    readonly last4?: string | null;
  }>;
}

export interface PosCartAutosave {
  /** The bill that was on the screen, as a held bill (null when none). */
  load(): Promise<HeldCartDto | null>;
  /** The bill now, or null once it is completed, held or cleared. */
  save(cart: HoldCartBody | null): Promise<void>;
}

/** CFD-09: the counter's side of the screen ads. */
export interface PosDisplayAds {
  /** `GET /pos/display-schedule`: every playlist that can play at this branch. */
  schedule(): Promise<DisplayScheduleDto>;
  /** `POST /pos/display-plays`: at most 200 plays; a play sent before is counted once. */
  recordPlays(plays: readonly DisplayPlay[]): Promise<RecordDisplayPlaysResultDto>;
}

/** POS-33: what `POST /sales/:id/e-receipt` takes. */
export interface EReceiptRequest {
  readonly channels?: readonly ("whatsapp" | "email" | "sms")[];
  readonly phone?: string;
  readonly email?: string;
  readonly captureId?: string;
}

export interface PosEReceipts {
  send(saleId: string, request: EReceiptRequest): Promise<EReceiptDto>;
  /** A new display QR (a retried request with the same id returns the same capture, no token). */
  createCapture(id: string): Promise<{ capture: ReceiptCaptureDto; url: string | null }>;
  /** Asked every few seconds while the customer fills in the QR page. */
  getCapture(id: string): Promise<ReceiptCaptureDto>;
}

/** A QR of an amount for one counter: a retried request (same id) returns the same QR. */
export interface QrRequest {
  readonly id: string;
  readonly terminalId: string;
  readonly amountPaisa: number;
  readonly billRef: string | null;
}

/** POS-25: the counter's side of a dynamic Bangla QR payment. */
export interface PosQrPayments {
  create(request: QrRequest): Promise<PaymentIntentDto>;
  /** Asked every few seconds while the customer pays: the acquirer's callback marks it paid. */
  get(id: string): Promise<PaymentIntentDto>;
  /** The cashier types the transaction id from the customer's app (a supervisor when the acquirer calls back). */
  confirm(id: string, transactionId: string): Promise<PaymentIntentDto>;
  cancel(id: string): Promise<void>;
}

/** The parts of a receipt the counter cannot know offline: the shop's name and address. */
export type ReceiptHeader = Pick<ReceiptDto, "business" | "branch" | "mushak">;

/** POS-28: a bill kept at the counter because the server could not be reached. */
export interface QueuedBill {
  readonly id: string;
  /** The cashier who made it; only their session uploads it (their shift must be open). */
  readonly userId: string;
  readonly userName: string;
  readonly branchId: string;
  /** The `origin: "offline"` request, with the bill's time and the prices charged. */
  readonly body: CreateSaleBody;
  /** The provisional receipt printed at the counter. */
  readonly receipt: ReceiptDto;
  readonly totalPaisa: number;
  readonly queuedAt: string;
  readonly attempts: number;
  readonly lastError: string | null;
  /** The server refused it (too old, outside the shift, …): a manager enters it by hand. */
  readonly refused: {
    readonly rule: string | null;
    readonly message: string;
    readonly at: string;
  } | null;
}

export interface OfflineQueueState {
  /** False after a call failed to reach the server, until one succeeds again. */
  readonly online: boolean;
  /** Every bill kept in this browser, oldest first. */
  readonly bills: readonly QueuedBill[];
  readonly uploading: boolean;
}

export interface PosOfflineQueue {
  subscribe(listener: () => void): () => void;
  snapshot(): OfflineQueueState;
  /** Keeps the bill durably before the counter prints its receipt. */
  add(bill: QueuedBill): Promise<void>;
  /** Sends this cashier's waiting bills now. */
  uploadNow(): Promise<void>;
  /** Drops a refused bill once a manager has entered it by hand. */
  discard(id: string): Promise<void>;
  /** The header of the last receipt the server sent, for printing offline. */
  receiptHeader(): ReceiptHeader | null;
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

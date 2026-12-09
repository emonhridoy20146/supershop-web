import {
  businessDateOf,
  priceCart,
  uuidv7,
  type CartPayment,
  type ChangeCreditTarget,
  type HeldCartDto,
  type ManualDiscount,
  type OverrideDto,
  type OverrideType,
  type PosCatalogDto,
  type PosCatalogItemDto,
  type PricingCoupon,
  type PricingIssue,
  type PricingResult,
  type SaleBuyer,
  type ShiftDto,
} from "@supershop/shared";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  cartReducer,
  cartSerials,
  emptyCart,
  linesMissingSerials,
  toHoldBody,
  toPricingCart,
  toSaleBody,
  type CartState,
} from "./cart/cart";
import { indexCatalog, resolveScan, type CatalogIndex, type ScaleSetup } from "./cart/catalog";
import { PosDataError, type PosCustomer, type PosDataSource } from "./data-source";
import { checkPrescription } from "./pharmacy-model";
import {
  isUnreachable,
  offlinePaymentProblem,
  offlineReceipt,
  paidBillOfReceipt,
  paidBillOfSale,
  toOfflineSaleBody,
  type PaidBill,
} from "./offline";

/** A short message on the counter's status line (never a blocking dialog, 05 §9). */
export interface PosNotice {
  readonly tone: "info" | "success" | "warning" | "destructive";
  readonly text: string;
  readonly at: number;
}

/** What needs a manager's PIN before the bill can be paid. */
export interface PendingApproval {
  readonly type: OverrideType;
  readonly issue: PricingIssue;
}

const APPROVAL_OF: Partial<Record<PricingIssue["code"], OverrideType>> = {
  DISCOUNT_LIMIT: "discount",
  PRICE_OVERRIDE: "price",
  CREDIT_LIMIT: "credit_limit",
};

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
}

/** The minute, so scheduled promotions start and end while the screen is open. */
function useMinuteClock(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  return Math.floor(now / 60_000) * 60_000;
}

/**
 * The counter's state and actions: catalog, shift, the bill priced live with the shared engine,
 * and checkout through the data source.
 */
export function usePos(source: PosDataSource, options: { scale?: ScaleSetup } = {}) {
  const [catalog, setCatalog] = useState<{ dto: PosCatalogDto; index: CatalogIndex } | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [shift, setShift] = useState<ShiftDto | null | undefined>(undefined);
  const [shiftError, setShiftError] = useState<string | null>(null);
  const [cart, dispatch] = useReducer(cartReducer, undefined, () => emptyCart(uuidv7()));
  const [coupons, setCoupons] = useState<ReadonlyMap<string, PricingCoupon>>(new Map());
  const [notice, setNotice] = useState<PosNotice | null>(null);
  const [lastSale, setLastSale] = useState<PaidBill | null>(null);
  const [paying, setPaying] = useState(false);
  /** POS-24: the serial-tracked product waiting for its serial / IMEI to be scanned. */
  const [serialFor, setSerialFor] = useState<PosCatalogItemDto | null>(null);
  const minute = useMinuteClock();
  const versionRef = useRef<string | null>(null);

  const notify = useCallback(
    (tone: PosNotice["tone"], text: string) => setNotice({ tone, text, at: Date.now() }),
    [],
  );

  const applyCatalog = useCallback((next: PosCatalogDto | null) => {
    setCatalogError(null);
    if (next) {
      versionRef.current = next.version;
      setCatalog({ dto: next, index: indexCatalog(next) });
    }
  }, []);

  const refreshCatalog = useCallback(
    () =>
      source
        .loadCatalog(versionRef.current)
        .then(applyCatalog)
        .catch((error: unknown) => setCatalogError(errorText(error))),
    [applyCatalog, source],
  );

  const refreshShift = useCallback(
    () =>
      source
        .currentShift()
        .then((current) => {
          setShift(current);
          setShiftError(null);
        })
        .catch((error: unknown) => setShiftError(errorText(error))),
    [source],
  );

  useEffect(() => {
    let alive = true;
    source
      .loadCatalog(null)
      .then((next) => alive && applyCatalog(next))
      .catch((error: unknown) => alive && setCatalogError(errorText(error)));
    source
      .currentShift()
      .then((current) => alive && setShift(current))
      .catch((error: unknown) => alive && setShiftError(errorText(error)));
    // Prices and promotions change during the day: check for a new snapshot every 5 minutes.
    const timer = window.setInterval(() => void refreshCatalog(), 5 * 60_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [applyCatalog, refreshCatalog, source]);

  const result: PricingResult | null = useMemo(() => {
    if (!catalog) return null;
    return priceCart(
      toPricingCart(cart, { branchId: catalog.dto.branchId, at: new Date(minute).toISOString() }),
      {
        items: catalog.dto.items,
        promotions: catalog.dto.promotions,
        coupons: cart.couponCodes.flatMap((code) => {
          const coupon = coupons.get(code);
          return coupon ? [coupon] : [];
        }),
        customer: cart.customer?.pricing ?? null,
      },
      catalog.dto.rules,
    );
  }, [cart, catalog, coupons, minute]);

  /** CAT-06: the branch's scale label formats and the SKU behind each scale code. */
  const scaleSetup: ScaleSetup | undefined = useMemo(() => {
    if (!catalog?.dto.scaleFormats || catalog.dto.scaleFormats.length === 0) return undefined;
    const variantByScaleCode = new Map<string, string>();
    for (const item of catalog.dto.items) {
      if (item.scaleCode) variantByScaleCode.set(item.scaleCode, item.variantId);
    }
    return { formats: catalog.dto.scaleFormats, variantByScaleCode };
  }, [catalog]);

  const approvals: PendingApproval[] = useMemo(
    () =>
      (result?.issues ?? []).flatMap((issue) => {
        const type = APPROVAL_OF[issue.code];
        return issue.severity === "approval" && !issue.approved && type ? [{ type, issue }] : [];
      }),
    [result],
  );
  const errors = useMemo(
    () => (result?.issues ?? []).filter((issue) => issue.severity === "error"),
    [result],
  );

  const addItem = useCallback(
    (item: PosCatalogItemDto, qtyMilli: number, labelPricePaisa: number | null = null) => {
      if (item.status !== "active" || item.saleBlockedReason) {
        notify("destructive", item.saleBlockedReason ?? `${item.name} cannot be sold`);
        return false;
      }
      if (item.trackSerial) {
        // POS-24: each piece is sold by its serial; the prompt adds it.
        setSerialFor(item);
        return true;
      }
      dispatch({
        type: "add",
        lineId: uuidv7(),
        variantId: item.variantId,
        qtyMilli,
        labelPricePaisa,
        at: Date.now(),
      });
      setLastSale(null);
      return true;
    },
    [notify],
  );

  /** POS-24: one piece of the product in the serial prompt; false (with a notice) if refused. */
  const addSerial = useCallback(
    (raw: string): boolean => {
      const item = serialFor;
      const serialNo = raw.trim().toUpperCase();
      if (!item || !serialNo) return false;
      if (!/^[A-Z0-9][A-Z0-9./-]{2,63}$/.test(serialNo)) {
        notify("destructive", `${serialNo} is not a serial number (3–64 letters or digits)`);
        return false;
      }
      if (cartSerials(cart).has(serialNo)) {
        notify("warning", `${serialNo} is already on this bill`);
        return false;
      }
      dispatch({
        type: "addSerial",
        lineId: uuidv7(),
        variantId: item.variantId,
        serialNo,
        at: Date.now(),
      });
      setLastSale(null);
      notify("success", `${item.name}: ${serialNo}`);
      return true;
    },
    [cart, notify, serialFor],
  );

  /** POS-24: pieces of serial-tracked products on the bill that still need their serial. */
  const missingSerials = useMemo(
    () =>
      linesMissingSerials(cart, (variantId) =>
        Boolean(catalog?.index.byVariant.get(variantId)?.trackSerial),
      ),
    [cart, catalog],
  );

  /** 7.X1: whether the bill's prescription-only medicines are covered by its prescription. */
  const prescriptionCheck = useMemo(
    () =>
      checkPrescription(
        cart,
        cart.prescription,
        (variantId) => catalog?.index.byVariant.get(variantId)?.drugClass,
        (variantId) => catalog?.index.byVariant.get(variantId)?.name ?? "a medicine",
        businessDateOf(new Date()),
      ),
    [cart, catalog],
  );

  /** A scan or a typed code; returns false when nothing matched (the box then searches). */
  const scan = useCallback(
    (raw: string): boolean => {
      if (!catalog) {
        notify("warning", "The price list is still loading");
        return false;
      }
      const found = resolveScan(catalog.index, raw, options.scale ?? scaleSetup);
      if (found.kind === "unknown") return false;
      if (found.expiryDate && found.expiryDate < businessDateOf(new Date())) {
        notify(
          "destructive",
          `${found.item.name} expired on ${found.expiryDate}; it cannot be sold`,
        );
        return true;
      }
      return addItem(found.item, found.qtyMilli, found.labelPricePaisa);
    },
    [addItem, catalog, notify, options.scale, scaleSetup],
  );

  /** Records what left the counter without a sale (POS-02, POS-21); never blocks the cashier. */
  const report = useCallback(
    (type: "line_removed" | "bill_cancelled", lineIds: readonly string[], reason: string) => {
      const lines = cart.lines
        .filter((line) => lineIds.includes(line.id))
        .map((line) => {
          const priced = result?.lines.find(
            (entry) => entry.sourceLineId === line.id || entry.lineId === line.id,
          );
          return {
            variantId: line.variantId,
            qtyMilli: line.qtyMilli,
            unitPricePaisa: priced?.unitPricePaisa ?? 0,
          };
        });
      if (lines.length === 0) return;
      void source
        .recordEvents({
          events: [
            {
              id: uuidv7(),
              type,
              occurredAt: new Date().toISOString(),
              cartId: cart.id,
              lines,
              reason,
            },
          ],
        })
        .catch((error: unknown) => notify("warning", `Not recorded: ${errorText(error)}`));
    },
    [cart.id, cart.lines, notify, result, source],
  );

  /** RPT-06: a drawer opened without a sale is recorded with its approved reason. */
  const recordNoSale = useCallback(
    (reason: string) => {
      void source
        .recordEvents({
          events: [
            {
              id: uuidv7(),
              type: "drawer_opened",
              occurredAt: new Date().toISOString(),
              cartId: cart.id,
              lines: [],
              reason,
            },
          ],
        })
        .catch((error: unknown) => notify("warning", `Not recorded: ${errorText(error)}`));
    },
    [cart.id, notify, source],
  );

  const removeLine = useCallback(
    (lineId: string, reason: string) => {
      if (!cart.lines.some((entry) => entry.id === lineId)) return;
      report("line_removed", [lineId], reason);
      dispatch({ type: "remove", lineId });
    },
    [cart.lines, report],
  );

  const addCoupon = useCallback(
    async (raw: string) => {
      const code = raw.trim().toUpperCase();
      if (!code) return;
      try {
        const coupon = await source.findCoupon(code, cart.customer?.id ?? null);
        if (!coupon) {
          notify("destructive", `Coupon ${code} was not found`);
          return;
        }
        setCoupons((current) => new Map(current).set(code, coupon));
        dispatch({ type: "addCoupon", code });
        notify("success", `Coupon ${code} added`);
      } catch (error) {
        notify("destructive", errorText(error));
      }
    },
    [cart.customer, notify, source],
  );

  const setCustomer = useCallback(
    async (
      customer: {
        id: string;
        code: string;
        name: string;
        phone: string | null;
        groupName: string | null;
      } | null,
    ) => {
      if (!customer) {
        dispatch({ type: "customer", customer: null });
        return;
      }
      const pricing = await source.pricingCustomer(customer.id);
      const { storeCreditPaisa, ...pricingCustomer } = pricing;
      const attached: PosCustomer = { ...customer, pricing: pricingCustomer, storeCreditPaisa };
      dispatch({ type: "customer", customer: attached });
    },
    [source],
  );

  /** Puts the approval on what it approves; the engine then counts the issue as approved. */
  const applyApproval = useCallback(
    (pending: PendingApproval, approval: OverrideDto) => {
      const { issue } = pending;
      if (pending.type === "price" && issue.lineId) {
        const line = cart.lines.find((entry) => entry.id === issue.lineId);
        if (line?.priceOverride)
          dispatch({
            type: "priceOverride",
            lineId: line.id,
            override: { ...line.priceOverride, approvalId: approval.id },
          });
      } else if (pending.type === "discount") {
        const line = issue.lineId ? cart.lines.find((entry) => entry.id === issue.lineId) : null;
        if (line?.manualDiscount)
          dispatch({
            type: "lineDiscount",
            lineId: line.id,
            discount: { ...line.manualDiscount, approvalId: approval.id } as ManualDiscount,
          });
        else if (cart.billDiscount)
          dispatch({
            type: "billDiscount",
            discount: { ...cart.billDiscount, approvalId: approval.id } as ManualDiscount,
          });
      }
    },
    [cart.billDiscount, cart.lines],
  );

  const newBill = useCallback(() => {
    dispatch({ type: "reset", id: uuidv7() });
    setCoupons(new Map());
  }, []);

  /** Voids the bill before payment (POS-10); the lines and the reason are recorded. */
  const cancelBill = useCallback(
    (reason: string) => {
      report(
        "bill_cancelled",
        cart.lines.map((line) => line.id),
        reason,
      );
      newBill();
    },
    [cart.lines, newBill, report],
  );

  /** The bill priced with these payments: rounding, change and what is still due. */
  const quote = useCallback(
    (payments: readonly CartPayment[]): PricingResult | null => {
      if (!catalog) return null;
      return priceCart(
        toPricingCart(
          { ...cart, payments },
          { branchId: catalog.dto.branchId, at: new Date().toISOString() },
        ),
        {
          items: catalog.dto.items,
          promotions: catalog.dto.promotions,
          coupons: cart.couponCodes.flatMap((code) => {
            const coupon = coupons.get(code);
            return coupon ? [coupon] : [];
          }),
          customer: cart.customer?.pricing ?? null,
        },
        catalog.dto.rules,
      );
    },
    [cart, catalog, coupons],
  );

  /**
   * Completes the sale with these payments (POS-05) and returns it, or throws. When the server
   * cannot be reached and the host keeps bills offline (POS-28), the bill is kept for upload and
   * comes back with its provisional receipt.
   */
  const pay = useCallback(
    async (
      payments: readonly CartPayment[],
      options: {
        readonly buyer?: SaleBuyer | null;
        /** POS-27: part of the change kept on the customer's account. */
        readonly changeCredit?: {
          readonly to: ChangeCreditTarget;
          readonly amountPaisa: number;
        } | null;
      } = {},
    ): Promise<PaidBill> => {
      const priced = quote(payments);
      if (!priced) throw new PosDataError("The price list is still loading");
      // The buyer just entered (POS-32) goes with this attempt; the reducer keeps it too.
      const buyer = options.buyer === undefined ? cart.buyer : options.buyer;
      const withPayments: CartState = { ...cart, payments, buyer };
      const blocking = priced.issues.find(
        (issue) => issue.severity === "error" || (issue.severity === "approval" && !issue.approved),
      );
      if (blocking) throw new PosDataError(blocking.message, blocking.rule, blocking);
      if (!priced.status.fullyPaid) throw new PosDataError("The payments do not cover the bill");
      if (missingSerials.length > 0)
        throw new PosDataError(
          "Scan the serial / IMEI of every piece of a serial-tracked product first",
          "SERIALS_REQUIRED",
        );
      if (!prescriptionCheck.ok)
        throw new PosDataError(prescriptionCheck.message, prescriptionCheck.rule);
      setPaying(true);
      const body = {
        ...toSaleBody(withPayments, priced.totals.totalPaisa),
        changeCredit: options.changeCredit ?? null,
      };
      const soldAt = new Date().toISOString();
      try {
        const bill = paidBillOfSale(await source.createSale(body));
        setLastSale(bill);
        newBill();
        return bill;
      } catch (error) {
        if (error instanceof PosDataError && error.rule === "PRICING_MISMATCH") {
          await refreshCatalog();
        }
        const queue = source.offline;
        if (!queue || !isUnreachable(error) || !shift) throw error;
        const problem = offlinePaymentProblem(payments);
        if (problem) throw new PosDataError(problem, null, null, 0);
        // The customer's account cannot be credited without the server: all change goes back.
        if (body.changeCredit)
          throw new PosDataError(
            "The server cannot be reached: hand back all the change in cash, then complete the sale",
            null,
            null,
            0,
          );
        const receipt = offlineReceipt({
          id: body.id,
          soldAt,
          result: priced,
          session: source.session,
          terminalCode: shift.terminal.code,
          header: queue.receiptHeader(),
          layout: catalog?.dto.receipt,
          customer: cart.customer,
          buyer,
        });
        await queue.add({
          id: body.id,
          userId: source.session.user.id,
          userName: source.session.user.name,
          branchId: source.session.branch.id,
          body: toOfflineSaleBody(body, priced.lines, soldAt),
          receipt,
          totalPaisa: priced.totals.totalPaisa,
          queuedAt: soldAt,
          attempts: 0,
          lastError: null,
          refused: null,
        });
        const bill = paidBillOfReceipt(body.id, receipt);
        setLastSale(bill);
        newBill();
        return bill;
      } finally {
        setPaying(false);
      }
    },
    [
      cart,
      catalog,
      missingSerials,
      newBill,
      prescriptionCheck,
      quote,
      refreshCatalog,
      shift,
      source,
    ],
  );

  const hold = useCallback(
    async (label: string) => {
      await source.hold(toHoldBody(cart, uuidv7(), label));
      newBill();
      notify("success", `Bill held as “${label}”`);
    },
    [cart, newBill, notify, source],
  );

  /** Puts a held (or autosaved) bill back on the screen with its customer and coupons. */
  const applyHeld = useCallback(
    async (taken: HeldCartDto, message: string) => {
      let customer: PosCustomer | null = null;
      if (taken.cart.customerId) {
        try {
          const [found, pricing] = await Promise.all([
            source.getCustomer(taken.cart.customerId),
            source.pricingCustomer(taken.cart.customerId),
          ]);
          const { storeCreditPaisa, ...pricingCustomer } = pricing;
          customer = {
            id: found.id,
            code: found.code,
            name: found.name,
            phone: found.phone,
            groupName: found.group?.name ?? null,
            pricing: pricingCustomer,
            storeCreditPaisa,
          };
        } catch {
          notify("warning", "The bill's customer could not be loaded; attach them again");
        }
      }
      for (const code of taken.cart.couponCodes) {
        const coupon = await source.findCoupon(code, taken.cart.customerId).catch(() => null);
        if (coupon) setCoupons((current) => new Map(current).set(code, coupon));
      }
      dispatch({ type: "recall", held: taken, customer, at: Date.now() });
      notify("info", message);
    },
    [notify, source],
  );

  const recall = useCallback(
    async (held: HeldCartDto) => {
      const taken = await source.recall(held.id);
      await applyHeld(taken, `Bill “${taken.label}” recalled`);
    },
    [applyHeld, source],
  );

  // docs/08 §7: where the host keeps the bill on the screen (the desktop's database), the bill
  // in progress comes back after a crash or power cut, and is saved as it changes.
  const restoring = useRef(false);
  const [restoreDone, setRestoreDone] = useState(false);
  const autosave = source.autosave;
  useEffect(() => {
    if (!autosave || restoring.current || !catalog || !shift) return;
    restoring.current = true;
    void autosave
      .load()
      .then(async (held) => {
        if (held && held.cart.lines.length > 0) {
          await applyHeld(held, "The bill that was open when the till stopped is back");
        }
      })
      .finally(() => setRestoreDone(true));
  }, [applyHeld, autosave, catalog, shift]);
  useEffect(() => {
    // Nothing is saved until the earlier bill was read back, so it is never overwritten.
    if (!autosave || !restoreDone) return;
    const timer = setTimeout(() => {
      void autosave.save(
        cart.lines.length > 0 ? toHoldBody(cart, uuidv7(), "Bill in progress") : null,
      );
    }, 300);
    return () => clearTimeout(timer);
  }, [autosave, cart, restoreDone]);

  return {
    source,
    catalog: catalog?.index ?? null,
    catalogDto: catalog?.dto ?? null,
    catalogError,
    refreshCatalog,
    shift,
    shiftError,
    setShift,
    refreshShift,
    cart,
    dispatch,
    result,
    approvals,
    errors,
    notice,
    notify,
    lastSale,
    paying,
    scan,
    addItem,
    serialFor,
    closeSerialPrompt: () => setSerialFor(null),
    openSerialPrompt: (item: PosCatalogItemDto) => setSerialFor(item),
    addSerial,
    missingSerials,
    prescriptionCheck,
    removeLine,
    recordNoSale,
    addCoupon,
    setCustomer,
    applyApproval,
    quote,
    pay,
    hold,
    recall,
    newBill,
    cancelBill,
  };
}

export type PosController = ReturnType<typeof usePos>;

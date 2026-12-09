import {
  addPaisa,
  formatBDT,
  formatQty,
  maskName,
  milliQty,
  needsPrescription,
  paisa,
  type OverrideType,
  type PosCatalogItemDto,
  type PricedLine,
} from "@supershop/shared";
import {
  Ban,
  BadgePercent,
  Building2,
  FileSignature,
  Calculator,
  CircleDollarSign,
  LogOut,
  Monitor,
  PauseCircle,
  PlayCircle,
  ReceiptText,
  RotateCcw,
  Search,
  ShieldAlert,
  Tag,
  Trash2,
  Usb,
  UserRound,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { sellsInFractions, searchCatalog, type ScaleSetup } from "./cart/catalog";
import type { PosDataSource } from "./data-source";
import { beep, type PosDevices } from "./devices";
import { changeKeptText, handBackOf, type PaidBill } from "./offline";
import { displayChannelName, openDisplayChannel, type DisplayState, type PayTo } from "./display";
import type { ShownPlaylist } from "./display-ads";
import { useDisplayAds } from "./use-display-ads";
import { ApprovalDialog } from "./dialogs/approval-dialog";
import {
  CouponDialog,
  HoldDialog,
  PriceCheckDialog,
  RecallDialog,
  VoidBillDialog,
} from "./dialogs/bill-dialogs";
import { BuyerDialog } from "./dialogs/buyer-dialog";
import { PrescriptionDialog } from "./dialogs/prescription-dialog";
import { CustomerDialog } from "./dialogs/customer-dialog";
import { SerialDialog } from "./dialogs/serial-dialog";
import { OfflineBillsDialog, offlineCounts, useOfflineQueue } from "./dialogs/offline-dialog";
import { DiscountDialog, QtyDialog, RemoveLineDialog } from "./dialogs/line-dialogs";
import { PaymentDialog } from "./dialogs/payment-dialog";
import { ReturnDialog } from "./dialogs/return-dialog";
import {
  CashDialog,
  CloseShiftDialog,
  OpenShiftScreen,
  XReportDialog,
} from "./dialogs/shift-dialogs";
import { EReceiptDialog } from "./dialogs/e-receipt-dialog";
import { SmsReceiptDialog } from "./dialogs/sms-receipt-dialog";
import { errorText, usePos, type PendingApproval, type PosController } from "./use-pos";
import { PosButton, Kbd } from "./ui/button";
import { cn } from "./ui/cn";
import { PosAlert } from "./ui/field";
import { PosMoney } from "./ui/money";

type DialogName =
  | "pay"
  | "qty"
  | "discount"
  | "remove"
  | "customer"
  | "hold"
  | "recall"
  | "coupon"
  | "buyer"
  | "prescription"
  | "void"
  | "price"
  | "return"
  | "cash"
  | "x"
  | "offline"
  | "sms"
  | "e-receipt"
  | "close";

const MUTE_KEY = "supershop.pos.muted";

function readMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

/** The lines the engine priced for one cart line (a free part may be split off). */
function pricedOf(lines: readonly PricedLine[], lineId: string): PricedLine[] {
  return lines.filter((line) => line.sourceLineId === lineId || line.lineId === lineId);
}

function Totals({ pos }: { pos: PosController }) {
  const totals = pos.result?.totals;
  if (!totals) return null;
  const rows: [string, number, string?][] = [
    ["Subtotal", totals.subtotalPaisa],
    ...(totals.discountPaisa > 0
      ? [["Discount", -totals.discountPaisa, "text-success-strong"] as [string, number, string]]
      : []),
    ...(totals.chargesPaisa > 0 ? [["Charges", totals.chargesPaisa] as [string, number]] : []),
    ["VAT (included)", totals.vatPaisa],
  ];
  const rounding = totals.cashTotalPaisa !== totals.netPaisa;
  const count = pos.cart.lines.length;
  return (
    <div className="flex flex-col gap-1 border-b p-4" role="group" aria-label="Bill totals">
      {/* Screen readers hear the bill as it changes; the large figures below are for the eye. */}
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {count === 0
          ? "No items on the bill"
          : `${count} line${count === 1 ? "" : "s"}, total ${formatBDT(paisa(totals.cashTotalPaisa))}`}
      </p>
      {rows.map(([label, value, tone]) => (
        <div key={label} className="flex justify-between text-sm">
          <span className="text-muted-foreground">{label}</span>
          <PosMoney value={value} className={tone} />
        </div>
      ))}
      <div className="mt-2 flex items-end justify-between gap-2">
        <span className="text-lg font-semibold">TOTAL</span>
        <PosMoney value={totals.cashTotalPaisa} className="text-5xl font-bold" />
      </div>
      {rounding ? (
        <p className="text-right text-xs text-muted-foreground">
          Cash, rounded · by card or wallet <PosMoney value={totals.netPaisa} />
        </p>
      ) : null}
      {pos.result && pos.result.savings.totalPaisa > 0 ? (
        <p className="text-right text-sm font-medium text-success-strong">
          Customer saves <PosMoney value={pos.result.savings.totalPaisa} />
        </p>
      ) : null}
      {pos.result && pos.result.points.earned > 0 ? (
        <p className="text-right text-sm text-muted-foreground">
          Earns {pos.result.points.earned} points
        </p>
      ) : null}
    </div>
  );
}

/** Online, offline with bills waiting, or bills refused (POS-28); opens the offline bills. */
function ConnectionPill({
  pos,
  online,
  waiting,
  refused,
  onOpen,
}: {
  pos: PosController;
  online: boolean;
  waiting: number;
  refused: number;
  onOpen?: () => void;
}) {
  const offline = !online || pos.source.mode === "offline";
  const bills = (count: number) => `${count} bill${count === 1 ? "" : "s"}`;
  const label = refused
    ? `${bills(refused)} refused`
    : !online
      ? waiting
        ? `Offline · ${bills(waiting)} waiting`
        : "Offline"
      : waiting
        ? `Sending ${bills(waiting)}`
        : pos.catalogError
          ? "Price list not updated"
          : pos.source.mode === "online"
            ? "Online"
            : "Offline";
  const tone =
    refused || !online || pos.catalogError
      ? "bg-destructive-soft text-destructive-strong"
      : waiting
        ? "bg-warning-soft text-warning-strong"
        : "bg-success-soft text-success-strong";
  const content = (
    <>
      {offline || pos.catalogError ? (
        <WifiOff className="size-3.5" aria-hidden />
      ) : (
        <Wifi className="size-3.5" aria-hidden />
      )}
      {label}
    </>
  );
  const className = cn(
    "flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
    tone,
  );
  const pill = onOpen ? (
    <button type="button" className={cn(className, "hover:opacity-80")} onClick={onOpen}>
      {content}
    </button>
  ) : (
    <span className={className}>{content}</span>
  );
  return (
    <>
      {pill}
      <span className="sr-only" aria-live="assertive">
        {offline ? "The server cannot be reached. Bills are kept on this counter." : ""}
      </span>
    </>
  );
}

function CustomerPanel({ pos, onOpen }: { pos: PosController; onOpen: () => void }) {
  const customer = pos.cart.customer;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full items-start justify-between gap-2 border-b p-4 text-left hover:bg-accent"
    >
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="flex items-center gap-2 text-sm text-muted-foreground">
          <UserRound className="size-4" aria-hidden />
          Customer <Kbd>F3</Kbd>
        </span>
        {customer ? (
          <>
            <span className="truncate text-base font-semibold">{customer.name}</span>
            <span className="text-xs text-muted-foreground">
              {[customer.code, customer.phone, customer.groupName].filter(Boolean).join(" · ")}
            </span>
          </>
        ) : (
          <span className="text-base">Walk-in · add by phone</span>
        )}
      </span>
      {customer ? (
        <span className="flex shrink-0 flex-col items-end text-xs">
          <span>{customer.pricing.pointsBalance ?? 0} pts</span>
          {customer.pricing.creditAvailablePaisa != null ? (
            <span>
              Credit <PosMoney value={customer.pricing.creditAvailablePaisa} />
            </span>
          ) : null}
          {customer.storeCreditPaisa > 0 ? (
            <span>
              Store credit <PosMoney value={customer.storeCreditPaisa} />
            </span>
          ) : null}
        </span>
      ) : null}
    </button>
  );
}

function ScanBox({
  pos,
  inputRef,
  muted,
}: {
  pos: PosController;
  inputRef: React.RefObject<HTMLInputElement | null>;
  muted: boolean;
}) {
  const [text, setText] = useState("");
  const [results, setResults] = useState<PosCatalogItemDto[]>([]);
  const [active, setActive] = useState(0);

  const add = (item: PosCatalogItemDto, qty = 1000) => {
    if (pos.addItem(item, qty)) beep("ok", muted);
    else beep("error", muted);
    setText("");
    setResults([]);
  };

  const submit = () => {
    const raw = text.trim();
    if (raw === "") return;
    if (!pos.catalog) {
      // Keep what was scanned: it is added once the price list has loaded.
      pos.notify("warning", "The price list is still loading; press Enter again in a moment");
      return;
    }
    if (results.length > 0 && results[active]) return add(results[active]);
    // "3*code" sells three of the item scanned or typed.
    const times = /^(\d{1,3})\*(.+)$/.exec(raw);
    const code = times ? (times[2] ?? "") : raw;
    const count = times ? Number(times[1]) : 1;
    let added = false;
    for (let index = 0; index < count && count <= 999; index += 1) added = pos.scan(code) || added;
    if (added) {
      beep("ok", muted);
      setText("");
      return;
    }
    const found = pos.catalog ? searchCatalog(pos.catalog, code, 12) : [];
    if (found.length === 0) {
      beep("error", muted);
      pos.notify("destructive", `Nothing matches “${code}”`);
      setText("");
    } else if (found.length === 1 && found[0]) add(found[0]);
    else {
      setResults(found);
      setActive(0);
    }
  };

  return (
    <div className="relative">
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        className="flex items-center gap-2"
      >
        <label htmlFor="pos-scan" className="sr-only">
          Scan or search
        </label>
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <input
            id="pos-scan"
            ref={inputRef}
            autoFocus
            autoComplete="off"
            spellCheck={false}
            value={text}
            placeholder={
              pos.catalog
                ? "Scan a barcode, or type a name or SKU  (F2)"
                : "Loading the price list…  (scans wait for it)"
            }
            aria-busy={pos.catalog ? undefined : true}
            onChange={(event) => {
              setText(event.target.value);
              setResults([]);
            }}
            onKeyDown={(event) => {
              if (results.length === 0) return;
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setActive((current) => Math.min(results.length - 1, current + 1));
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setActive((current) => Math.max(0, current - 1));
              } else if (event.key === "Escape") {
                setResults([]);
              }
            }}
            role="combobox"
            aria-expanded={results.length > 0}
            aria-controls="pos-scan-results"
            aria-activedescendant={
              results[active] ? `pos-result-${results[active].variantId}` : undefined
            }
            className="h-14 w-full rounded-md border border-input bg-background pr-3 pl-11 text-lg outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
          />
        </div>
      </form>
      {results.length > 0 ? (
        <ul
          id="pos-scan-results"
          role="listbox"
          aria-label="Matching items"
          className="absolute inset-x-0 top-full z-30 mt-1 max-h-96 overflow-y-auto rounded-md border bg-popover text-popover-foreground shadow-lg"
        >
          {results.map((item, index) => (
            <li
              key={item.variantId}
              id={`pos-result-${item.variantId}`}
              role="option"
              aria-selected={index === active}
              onMouseDown={(event) => {
                event.preventDefault();
                add(item);
              }}
              className={cn(
                "flex cursor-pointer items-center justify-between gap-3 px-3 py-2",
                index === active ? "bg-accent" : "hover:bg-accent/60",
              )}
            >
              <span className="flex min-w-0 flex-col">
                <span className="truncate font-medium">{item.name}</span>
                <span className="font-mono text-xs text-muted-foreground">{item.sku}</span>
                {item.saleBlockedReason || item.status !== "active" ? (
                  <span className="text-xs font-medium text-destructive-strong">
                    {item.saleBlockedReason ?? "Not for sale"}
                  </span>
                ) : null}
              </span>
              <PosMoney
                value={item.branchPricePaisa ?? item.zonePricePaisa ?? item.basePricePaisa}
              />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function CartLines({ pos, flashId }: { pos: PosController; flashId: string | null }) {
  const listRef = useRef<HTMLDivElement | null>(null);
  const rewards = (pos.result?.lines ?? []).filter(
    (line) => line.sourceLineId === null && line.isReward,
  );
  useEffect(() => {
    const selected = listRef.current?.querySelector('[aria-selected="true"]');
    if (selected instanceof HTMLElement) selected.scrollIntoView({ block: "nearest" });
  }, [pos.cart.selectedLineId]);
  if (pos.cart.lines.length === 0)
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center text-muted-foreground">
        <ReceiptText className="size-10" aria-hidden />
        <p className="text-lg">Scan the first item</p>
        <p className="text-sm">Or press F5 to recall a held bill, F9 for a return.</p>
      </div>
    );
  return (
    <div
      ref={listRef}
      className="min-h-0 flex-1 overflow-y-auto focus-visible:outline-2 focus-visible:outline-ring"
      role="listbox"
      aria-label="Bill lines"
      tabIndex={0}
      aria-activedescendant={
        pos.cart.selectedLineId ? `pos-line-${pos.cart.selectedLineId}` : undefined
      }
    >
      <div
        aria-hidden="true"
        className="sticky top-0 z-10 grid grid-cols-[1.5rem_minmax(0,1fr)_4.5rem_5.5rem] sm:grid-cols-[2rem_minmax(0,1fr)_5.5rem_6.5rem_7rem] gap-2 border-b bg-muted px-3 py-2 text-xs font-medium text-muted-foreground"
      >
        <span>#</span>
        <span>Item</span>
        <span className="text-right">Qty</span>
        <span className="hidden text-right sm:block">Price</span>
        <span className="text-right">Total</span>
      </div>
      {pos.cart.lines.map((line, index) => {
        const item = pos.catalog?.byVariant.get(line.variantId);
        const priced = pricedOf(pos.result?.lines ?? [], line.id);
        const first = priced[0];
        const total = addPaisa(...priced.map((entry) => paisa(entry.lineTotalPaisa)));
        const selected = pos.cart.selectedLineId === line.id;
        const issues = (pos.result?.issues ?? []).filter(
          (issue) => issue.lineId === line.id && issue.severity !== "warning",
        );
        return (
          <div
            key={line.id}
            id={`pos-line-${line.id}`}
            role="option"
            aria-selected={selected}
            onClick={() => pos.dispatch({ type: "select", lineId: line.id })}
            className={cn(
              "grid cursor-pointer grid-cols-[1.5rem_minmax(0,1fr)_4.5rem_5.5rem] sm:grid-cols-[2rem_minmax(0,1fr)_5.5rem_6.5rem_7rem] items-center gap-2 border-b px-3 py-2",
              selected ? "bg-primary/10" : "hover:bg-accent/50",
              flashId === line.id && "animate-pulse",
            )}
          >
            <span className="text-sm text-muted-foreground tabular-nums">{index + 1}</span>
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-medium">
                {item?.name ?? first?.name ?? "Unknown item"}
              </span>
              <span className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                <span className="font-mono">{item?.sku ?? first?.sku}</span>
                {first && first.lineDiscountPaisa > 0 ? (
                  <span className="text-success-strong">
                    −<PosMoney value={first.lineDiscountPaisa} />{" "}
                    {first.lineDiscountKind === "manual" ? "discount" : "offer"}
                  </span>
                ) : null}
                {line.priceOverride ? (
                  <span className="text-warning-strong">price changed</span>
                ) : null}
                {line.labelPricePaisa != null ? <span>scale label</span> : null}
                {line.serialNos && line.serialNos.length > 0 ? (
                  <span className="font-mono">S/N {line.serialNos.join(", ")}</span>
                ) : null}
                {needsPrescription(item?.drugClass) ? (
                  <span className="font-medium text-info-strong">
                    {item?.drugClass === "controlled" ? "controlled Rx" : "Rx"}
                  </span>
                ) : null}
                {item?.trackSerial && (line.serialNos?.length ?? 0) * 1000 !== line.qtyMilli ? (
                  <span className="font-medium text-destructive-strong">serial needed</span>
                ) : null}
                {priced.some((entry) => entry.isReward) ? (
                  <span className="text-success-strong">part free</span>
                ) : null}
              </span>
              {issues.map((issue) => (
                <span
                  key={issue.code}
                  className={cn(
                    "text-xs font-medium",
                    issue.severity === "error" ? "text-destructive-strong" : "text-warning-strong",
                  )}
                >
                  {issue.message}
                </span>
              ))}
            </span>
            <span className="text-right tabular-nums">
              {formatQty(milliQty(line.qtyMilli))}
              {item && sellsInFractions(item) ? (
                <span className="text-xs text-muted-foreground"> {item.unitCode}</span>
              ) : null}
            </span>
            <span className="hidden text-right sm:block">
              {first ? <PosMoney value={first.unitPricePaisa} /> : "—"}
            </span>
            <span className="text-right font-semibold">
              {priced.length > 0 ? <PosMoney value={total} /> : "—"}
            </span>
          </div>
        );
      })}
      {rewards.map((line) => (
        <div
          key={line.lineId}
          role="option"
          aria-selected={false}
          aria-disabled="true"
          className="grid grid-cols-[1.5rem_minmax(0,1fr)_4.5rem_5.5rem] sm:grid-cols-[2rem_minmax(0,1fr)_5.5rem_6.5rem_7rem] items-center gap-2 border-b bg-success-soft/40 px-3 py-2"
        >
          <span />
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-medium">{line.name}</span>
            <span className="text-xs text-success-strong">Free with the offer</span>
          </span>
          <span className="text-right tabular-nums">{formatQty(milliQty(line.qtyMilli))}</span>
          <span className="hidden text-right sm:block">
            <PosMoney value={line.unitPricePaisa} />
          </span>
          <span className="text-right font-semibold">
            <PosMoney value={line.lineTotalPaisa} />
          </span>
        </div>
      ))}
    </div>
  );
}

function QuickPick({
  pos,
  onPick,
}: {
  pos: PosController;
  onPick: (item: PosCatalogItemDto) => void;
}) {
  const items = useMemo(
    () =>
      (pos.catalog?.items ?? [])
        .filter(
          (item) =>
            item.barcodes.length === 0 && item.status === "active" && !item.saleBlockedReason,
        )
        .slice(0, 24),
    [pos.catalog],
  );
  if (items.length === 0) return null;
  return (
    <section aria-label="Items without barcodes" className="border-t p-3">
      <h2 className="mb-2 text-xs font-medium text-muted-foreground">No barcode — tap to add</h2>
      <div className="grid grid-cols-3 gap-2 lg:grid-cols-6">
        {items.map((item) => (
          <button
            key={item.variantId}
            type="button"
            onClick={() => onPick(item)}
            className="flex h-16 flex-col items-start justify-center rounded-md border px-2 text-left text-sm hover:bg-accent"
          >
            <span className="line-clamp-1 font-medium">{item.name}</span>
            <PosMoney
              value={item.branchPricePaisa ?? item.zonePricePaisa ?? item.basePricePaisa}
              className="text-xs text-muted-foreground"
            />
          </button>
        ))}
      </div>
    </section>
  );
}

function Action({
  label,
  shortcut,
  icon: Icon,
  onClick,
  disabled,
  tone,
}: {
  label: string;
  shortcut?: string;
  icon: typeof Ban;
  onClick: () => void;
  disabled?: boolean;
  tone?: "destructive";
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-keyshortcuts={shortcut ? (shortcut === "Del" ? "Delete" : shortcut) : undefined}
      disabled={disabled}
      className={cn(
        "flex h-14 flex-col items-center justify-center gap-0.5 rounded-md border text-xs font-medium disabled:opacity-40",
        tone === "destructive"
          ? "text-destructive-strong hover:bg-destructive-soft"
          : "hover:bg-accent",
      )}
    >
      <span className="flex items-center gap-1">
        <Icon className="size-4" aria-hidden />
        {label}
      </span>
      {shortcut ? <Kbd>{shortcut}</Kbd> : null}
    </button>
  );
}

/** Builds what the customer display shows from the counter's state (CFD-01…05). */
function displayStateOf(
  pos: PosController,
  lastSale: PaidBill | null,
  shopName: string,
  paying: {
    paid: number;
    change: number;
    payTo: PayTo | null;
  } | null,
  receiptQrUrl: string | null = null,
  playlist: ShownPlaylist | null = null,
): DisplayState {
  if (lastSale && pos.cart.lines.length === 0) {
    return {
      phase: "paid",
      shopName,
      total: lastSale.totalPaisa,
      paid: lastSale.paidPaisa,
      // The cash handed back; what was kept for the customer shows on its own line.
      change: handBackOf(lastSale),
      savings: 0,
      pointsEarned: lastSale.pointsEarned,
      invoiceNo: lastSale.invoiceNo,
      customerName: lastSale.customerName ? maskName(lastSale.customerName) : null,
      changeKept: lastSale.changeCredit,
      receiptQrUrl,
    };
  }
  if (pos.cart.lines.length === 0 || !pos.result) {
    const display = pos.catalogDto?.display;
    return {
      phase: "idle",
      shopName,
      logoUrl: display?.logo?.url ?? null,
      images: (display?.idleImages ?? []).map((image) => image.url),
      imageSeconds: display?.idleImageSeconds ?? 8,
      playlist,
    };
  }
  const lines = pos.result.lines.map((line) => {
    const item = pos.catalog?.byVariant.get(line.variantId);
    return {
      name: line.name,
      qty: formatQty(milliQty(line.qtyMilli)),
      unitCode: item?.unitCode ?? "",
      weighed: item ? sellsInFractions(item) : false,
      unitPrice: line.unitPricePaisa,
      mrp: line.mrpPaisa !== null && line.mrpPaisa > line.unitPricePaisa ? line.mrpPaisa : null,
      gross: line.grossPaisa,
      amount: line.lineTotalPaisa,
      discount: line.lineDiscountPaisa,
      discountKind: line.lineDiscountKind,
      isReward: line.isReward,
    };
  });
  const newest = [...pos.cart.lines].sort((a, b) => b.touchedAt - a.touchedAt)[0];
  const lastIndex = newest
    ? pos.result.lines.findIndex(
        (line) => line.sourceLineId === newest.id || line.lineId === newest.id,
      )
    : -1;
  return {
    phase: "cart",
    shopName,
    lines,
    lastIndex,
    subtotal: pos.result.totals.subtotalPaisa,
    discount: pos.result.totals.discountPaisa,
    total: pos.result.totals.cashTotalPaisa,
    savings: {
      promotion: pos.result.savings.promotionPaisa,
      member: pos.result.savings.memberPaisa,
      coupon: pos.result.savings.couponPaisa,
      manual: pos.result.savings.manualPaisa,
      total: pos.result.savings.totalPaisa,
    },
    customerName: pos.cart.customer ? maskName(pos.cart.customer.name) : null,
    points: pos.cart.customer ? (pos.cart.customer.pricing.pointsBalance ?? 0) : null,
    paid: paying?.paid ?? null,
    change: paying?.change ?? null,
    payTo: paying?.payTo ?? null,
  };
}

function Counter({
  pos,
  devices,
  onExit,
  onOpenDisplay,
  onOpenDevices,
  embedded = false,
  exitLabel = "Back office",
}: {
  pos: PosController;
  devices: PosDevices;
  onExit?: () => void;
  onOpenDisplay?: (channel: string) => void;
  onOpenDevices?: () => void;
  embedded?: boolean;
  exitLabel?: string;
}) {
  const shift = pos.shift;
  const [dialog, setDialog] = useState<DialogName | null>(null);
  const [approval, setApproval] = useState<PendingApproval | null>(null);
  const [muted, setMuted] = useState(readMuted);
  const [flashId, setFlashId] = useState<string | null>(null);
  const [lastPaid, setLastPaid] = useState<PaidBill | null>(null);
  /** POS-33: the e-receipt QR page shown on the customer display, while the dialog waits. */
  const [receiptQrUrl, setReceiptQrUrl] = useState<string | null>(null);
  const [paying, setPaying] = useState<{
    paid: number;
    change: number;
    payTo: PayTo | null;
  } | null>(null);
  const scanRef = useRef<HTMLInputElement | null>(null);
  const session = pos.source.session;
  const queueState = useOfflineQueue(pos.source.offline);
  const queued = offlineCounts(queueState, session.user.id);
  const selected = pos.cart.lines.find((line) => line.id === pos.cart.selectedLineId) ?? null;
  const selectedItem = selected ? (pos.catalog?.byVariant.get(selected.variantId) ?? null) : null;
  const channelName = shift ? displayChannelName(session.branch.id, shift.terminal.code) : null;
  const channelRef = useRef<ReturnType<typeof openDisplayChannel> | null>(null);
  const playlist = useDisplayAds(pos.source.displayAds, session.branch.id, channelName);
  const displayState = displayStateOf(
    pos,
    lastPaid,
    session.branch.name,
    dialog === "pay" ? paying : null,
    receiptQrUrl,
    playlist,
  );
  const displayJson = JSON.stringify(displayState);

  useEffect(() => {
    if (!channelName) return;
    const channel = openDisplayChannel(channelName);
    channelRef.current = channel;
    return () => {
      channelRef.current = null;
      channel.close();
    };
  }, [channelName]);
  useEffect(() => {
    channelRef.current?.publish(JSON.parse(displayJson) as DisplayState);
  }, [channelName, displayJson]);

  // A HID POS scanner (POS-29) sends codes here instead of typing into the scan box.
  useEffect(() => {
    if (!devices.onScan) return;
    return devices.onScan((code) => {
      if (pos.scan(code)) beep("ok", muted);
      else {
        beep("error", muted);
        pos.notify("destructive", `Nothing matches “${code}”`);
      }
    });
  }, [devices, muted, pos]);

  // The newest line flashes once (05 §9).
  const newestId = useMemo(
    () => [...pos.cart.lines].sort((a, b) => b.touchedAt - a.touchedAt)[0]?.id ?? null,
    [pos.cart.lines],
  );
  const newestAt = useMemo(
    () => [...pos.cart.lines].sort((a, b) => b.touchedAt - a.touchedAt)[0]?.touchedAt ?? 0,
    [pos.cart.lines],
  );
  useEffect(() => {
    if (!newestId) return;
    const start = window.setTimeout(() => setFlashId(newestId), 0);
    const stop = window.setTimeout(() => setFlashId(null), 700);
    return () => {
      window.clearTimeout(start);
      window.clearTimeout(stop);
    };
  }, [newestId, newestAt]);

  const focusScan = useCallback(() => window.setTimeout(() => scanRef.current?.focus(), 0), []);
  const open = useCallback((name: DialogName) => {
    setDialog(name);
  }, []);
  const closeDialog = useCallback(
    (next: boolean) => {
      if (!next) {
        setDialog(null);
        focusScan();
      }
    },
    [focusScan],
  );

  const hasLines = pos.cart.lines.length > 0;
  const blocked = pos.errors.length > 0 || pos.approvals.length > 0;

  const pickQuick = (item: PosCatalogItemDto) => {
    if (pos.addItem(item, 1000)) {
      beep("ok", muted);
      if (sellsInFractions(item)) window.setTimeout(() => setDialog("qty"), 0);
    }
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (dialog !== null || approval !== null) return;
      const target = event.target as HTMLElement | null;
      const typing = target?.tagName === "INPUT" && target.id !== "pos-scan";
      const keys: Record<string, () => void> = {
        F2: () => scanRef.current?.focus(),
        F3: () => open("customer"),
        F4: () => hasLines && open("hold"),
        F5: () => open("recall"),
        F6: () => hasLines && open("discount"),
        F7: () => selected && open("qty"),
        F8: () => open("price"),
        F9: () => session.can("sale.return") && open("return"),
        F10: () => open("cash"),
        F12: () => hasLines && !blocked && open(pos.prescriptionCheck.ok ? "pay" : "prescription"),
      };
      const action = keys[event.key];
      if (action) {
        event.preventDefault();
        action();
        return;
      }
      if (typing) return;
      const scanEmpty = (scanRef.current?.value ?? "") === "";
      if (event.key === "Delete" && selected && scanEmpty) {
        event.preventDefault();
        open("remove");
      } else if (event.key === "ArrowUp" && scanEmpty) {
        event.preventDefault();
        pos.dispatch({ type: "moveSelection", delta: -1 });
      } else if (event.key === "ArrowDown" && scanEmpty) {
        event.preventDefault();
        pos.dispatch({ type: "moveSelection", delta: 1 });
      } else if (
        (event.key === "+" || event.key === "-") &&
        selected &&
        scanEmpty &&
        selectedItem
      ) {
        event.preventDefault();
        const step = 1000;
        const next = event.key === "+" ? selected.qtyMilli + step : selected.qtyMilli - step;
        pos.dispatch({ type: "setQty", lineId: selected.id, qtyMilli: Math.max(0, next) });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [approval, blocked, dialog, hasLines, open, pos, selected, selectedItem, session]);

  if (!shift) return null;

  /** The receipt link for the QR code, when the branch prints one (ORG-06). */
  const linkFor = async (saleId: string, wanted: boolean) =>
    wanted ? ((await pos.source.receiptLink(saleId).catch(() => null))?.path ?? null) : null;

  const reprint = async () => {
    if (!lastPaid) return;
    try {
      if (lastPaid.receipt) {
        // An offline bill: the server has no copy yet; print the provisional one again.
        await devices.printReceipt({ ...lastPaid.receipt, duplicate: true }, {});
        return;
      }
      const receipt = await pos.source.reprint(lastPaid.id);
      await devices.printReceipt(receipt, {
        receiptLinkPath: await linkFor(lastPaid.id, Boolean(receipt.layout?.showReceiptLinkQr)),
      });
    } catch (failure) {
      pos.notify("destructive", errorText(failure));
    }
  };

  return (
    <div
      className={cn(
        "flex flex-col bg-background text-foreground",
        embedded ? "h-full min-h-0" : "min-h-dvh lg:h-dvh",
      )}
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2">
        <h1 className="sr-only">
          Point of sale · {session.branch.name} · Counter {shift.terminal.code}
        </h1>
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className="font-semibold">{session.branch.code}</span>
          <span className="truncate text-muted-foreground">{session.branch.name}</span>
          <span>Counter {shift.terminal.code}</span>
          <span className="text-muted-foreground">{session.user.name}</span>
          <span className="font-mono text-xs text-muted-foreground">{shift.number}</span>
          {/* The desktop shows its own sync state in its top bar (POS-19). */}
          {pos.source.mode === "online" ? (
            <ConnectionPill
              pos={pos}
              online={queueState.online}
              waiting={queued.waiting + queued.others}
              refused={queued.refused}
              onOpen={pos.source.offline ? () => open("offline") : undefined}
            />
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <PosButton
            variant="ghost"
            size="icon"
            aria-label={muted ? "Turn scan sounds on" : "Mute scan sounds"}
            onClick={() => {
              const next = !muted;
              setMuted(next);
              try {
                window.localStorage.setItem(MUTE_KEY, next ? "1" : "0");
              } catch {
                // A preference only.
              }
            }}
          >
            {muted ? <VolumeX aria-hidden /> : <Volume2 aria-hidden />}
          </PosButton>
          {onOpenDevices ? (
            <PosButton variant="ghost" size="sm" onClick={onOpenDevices}>
              <Usb aria-hidden />
              Devices
            </PosButton>
          ) : null}
          {onOpenDisplay && channelName ? (
            <PosButton variant="ghost" size="sm" onClick={() => onOpenDisplay(channelName)}>
              <Monitor aria-hidden />
              Customer display
            </PosButton>
          ) : null}
          <PosButton variant="ghost" size="sm" onClick={() => open("x")}>
            X report
          </PosButton>
          <PosButton variant="ghost" size="sm" onClick={() => open("close")}>
            Close shift
          </PosButton>
          {onExit ? (
            <PosButton variant="ghost" size="sm" onClick={onExit}>
              <LogOut aria-hidden />
              {exitLabel}
            </PosButton>
          ) : null}
        </div>
      </header>
      <div className="grid flex-1 grid-cols-1 lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <main className="flex flex-col lg:min-h-0">
          <div className="flex flex-col gap-2 border-b p-3">
            <ScanBox pos={pos} inputRef={scanRef} muted={muted} />
            <div aria-live="polite" className="min-h-6">
              {pos.notice ? (
                <p
                  key={pos.notice.at}
                  className={cn(
                    "text-sm font-medium",
                    pos.notice.tone === "destructive" && "text-destructive-strong",
                    pos.notice.tone === "warning" && "text-warning-strong",
                    pos.notice.tone === "success" && "text-success-strong",
                  )}
                >
                  {pos.notice.text}
                </p>
              ) : null}
            </div>
            {lastPaid && !hasLines ? (
              <PosAlert
                tone={lastPaid.offline ? "warning" : "success"}
                className="flex flex-wrap items-center justify-between gap-2"
              >
                <span>
                  {lastPaid.offline ? "Offline bill" : "Sale"}{" "}
                  <span className="font-mono">{lastPaid.invoiceNo}</span>{" "}
                  {lastPaid.offline ? "kept; it is sent when the connection is back" : "complete"}
                  {lastPaid.changePaisa > 0 ? (
                    <>
                      {" "}
                      · hand back{" "}
                      <PosMoney value={handBackOf(lastPaid)} className="text-lg font-bold" />
                      {lastPaid.changeCredit ? (
                        <>
                          {" "}
                          (<PosMoney value={lastPaid.changeCredit.amountPaisa} />{" "}
                          {changeKeptText(lastPaid.changeCredit)})
                        </>
                      ) : null}
                    </>
                  ) : null}
                </span>
                <span className="flex flex-wrap gap-2">
                  {lastPaid.offline ? null : (
                    <PosButton
                      size="sm"
                      onClick={() => open(pos.source.eReceipts ? "e-receipt" : "sms")}
                    >
                      {pos.source.eReceipts ? "Send receipt" : "Send by SMS"}
                    </PosButton>
                  )}
                  <PosButton size="sm" onClick={() => void reprint()}>
                    Print a copy
                  </PosButton>
                </span>
              </PosAlert>
            ) : null}
            {pos.catalogError && !pos.catalog ? (
              <PosAlert tone="destructive">
                The price list could not be loaded: {pos.catalogError}{" "}
                <button
                  type="button"
                  className="underline"
                  onClick={() => void pos.refreshCatalog()}
                >
                  Try again
                </button>
              </PosAlert>
            ) : null}
          </div>
          <CartLines pos={pos} flashId={flashId} />
          <QuickPick pos={pos} onPick={pickQuick} />
        </main>
        <aside className="flex flex-col border-t lg:min-h-0 lg:border-t-0 lg:border-l">
          <CustomerPanel pos={pos} onOpen={() => open("customer")} />
          {pos.cart.buyer ? (
            <button
              type="button"
              onClick={() => open("buyer")}
              className="flex w-full items-start gap-2 border-b px-4 py-2 text-left text-sm hover:bg-accent"
            >
              <Building2 className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="flex min-w-0 flex-col">
                <span className="text-xs text-muted-foreground">Buyer on the tax invoice</span>
                <span className="truncate font-medium">{pos.cart.buyer.name}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {[pos.cart.buyer.address, pos.cart.buyer.bin ? `BIN ${pos.cart.buyer.bin}` : null]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
            </button>
          ) : null}
          {pos.cart.prescription || !pos.prescriptionCheck.ok ? (
            <button
              type="button"
              onClick={() => open("prescription")}
              className="flex w-full items-start gap-2 border-b px-4 py-2 text-left text-sm hover:bg-accent"
            >
              <FileSignature className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="flex min-w-0 flex-col">
                <span className="text-xs text-muted-foreground">Prescription</span>
                {pos.cart.prescription ? (
                  <span className="truncate font-medium">
                    {pos.cart.prescription.patientName} · {pos.cart.prescription.prescriberName}
                  </span>
                ) : null}
                {pos.prescriptionCheck.ok ? null : (
                  <span className="text-xs font-medium text-destructive-strong">
                    {pos.prescriptionCheck.message}
                  </span>
                )}
              </span>
            </button>
          ) : null}
          <Totals pos={pos} />
          {pos.cart.couponCodes.length > 0 || pos.result?.promotions.length ? (
            <div className="flex flex-col gap-1 border-b px-4 py-2 text-sm">
              {(pos.result?.promotions ?? []).map((promotion) => (
                <div key={promotion.promotionId} className="flex justify-between gap-2">
                  <span className="truncate text-success-strong">{promotion.name}</span>
                  <PosMoney value={-promotion.discountPaisa} />
                </div>
              ))}
            </div>
          ) : null}
          {pos.approvals.length > 0 || pos.errors.some((issue) => !issue.lineId) ? (
            <div className="flex flex-col gap-2 border-b p-3">
              {pos.errors
                .filter((issue) => !issue.lineId)
                .map((issue) => (
                  <PosAlert key={`${issue.code}-${issue.couponCode ?? ""}`} tone="destructive">
                    {issue.message}
                    {issue.couponCode ? (
                      <button
                        type="button"
                        className="ml-2 underline"
                        onClick={() =>
                          pos.dispatch({ type: "removeCoupon", code: issue.couponCode ?? "" })
                        }
                      >
                        Remove coupon
                      </button>
                    ) : null}
                  </PosAlert>
                ))}
              {pos.approvals.map((pending) => (
                <PosAlert
                  key={`${pending.issue.code}-${pending.issue.lineId ?? "bill"}`}
                  tone="warning"
                  className="flex items-center justify-between gap-2"
                >
                  <span>{pending.issue.message}</span>
                  <PosButton size="sm" onClick={() => setApproval(pending)}>
                    <ShieldAlert aria-hidden />
                    Manager
                  </PosButton>
                </PosAlert>
              ))}
            </div>
          ) : null}
          <div className="mt-auto flex flex-col gap-2 p-3">
            <PosButton
              variant="primary"
              size="xl"
              shortcut="F12"
              disabled={!hasLines || blocked || !pos.result}
              onClick={() => open(pos.prescriptionCheck.ok ? "pay" : "prescription")}
            >
              <CircleDollarSign className="size-6" aria-hidden />
              Pay
            </PosButton>
            <div className="grid grid-cols-4 gap-2">
              <Action
                label="Hold"
                shortcut="F4"
                icon={PauseCircle}
                onClick={() => open("hold")}
                disabled={!hasLines}
              />
              <Action
                label="Recall"
                shortcut="F5"
                icon={PlayCircle}
                onClick={() => open("recall")}
              />
              <Action
                label="Discount"
                shortcut="F6"
                icon={BadgePercent}
                onClick={() => open("discount")}
                disabled={!hasLines}
              />
              <Action
                label="Qty"
                shortcut="F7"
                icon={Calculator}
                onClick={() => open("qty")}
                disabled={!selected}
              />
              <Action label="Price" shortcut="F8" icon={Search} onClick={() => open("price")} />
              <Action
                label="Return"
                shortcut="F9"
                icon={RotateCcw}
                onClick={() => open("return")}
                disabled={!session.can("sale.return")}
              />
              <Action
                label="Cash"
                shortcut="F10"
                icon={CircleDollarSign}
                onClick={() => open("cash")}
              />
              <Action
                label="Coupon"
                icon={Tag}
                onClick={() => open("coupon")}
                disabled={!hasLines}
              />
              {pos.catalogDto?.rules.vatRegistered ? (
                <Action
                  label="Buyer"
                  icon={Building2}
                  onClick={() => open("buyer")}
                  disabled={!hasLines}
                />
              ) : null}
              <Action
                label="Remove"
                shortcut="Del"
                icon={Trash2}
                onClick={() => open("remove")}
                disabled={!selected}
                tone="destructive"
              />
              <Action
                label="Void bill"
                icon={Ban}
                onClick={() => open("void")}
                disabled={!hasLines}
                tone="destructive"
              />
            </div>
          </div>
        </aside>
      </div>

      <PaymentDialog
        pos={pos}
        open={dialog === "pay"}
        onOpenChange={closeDialog}
        onQuote={setPaying}
        online={queueState.online}
        onPaid={(bill) => {
          setLastPaid(bill);
          closeDialog(false);
          void (async () => {
            try {
              if (bill.cashPaid) await devices.openDrawer();
              if (bill.receipt) {
                await devices.printReceipt(bill.receipt, {});
                return;
              }
              const receipt = await pos.source.receipt(bill.id);
              await devices.printReceipt(receipt, {
                receiptLinkPath: await linkFor(bill.id, Boolean(receipt.layout?.showReceiptLinkQr)),
              });
            } catch (failure) {
              pos.notify("warning", `Sale saved; the receipt did not print: ${errorText(failure)}`);
            }
          })();
        }}
      />
      <SerialDialog pos={pos} />
      <QtyDialog
        pos={pos}
        line={selected}
        item={selectedItem}
        open={dialog === "qty"}
        onOpenChange={closeDialog}
        readScale={devices.readScale}
      />
      <DiscountDialog
        pos={pos}
        line={selected}
        item={selectedItem}
        open={dialog === "discount"}
        onOpenChange={closeDialog}
      />
      <RemoveLineDialog
        pos={pos}
        line={selected}
        item={selectedItem}
        open={dialog === "remove"}
        onOpenChange={closeDialog}
      />
      <CustomerDialog pos={pos} open={dialog === "customer"} onOpenChange={closeDialog} />
      <HoldDialog pos={pos} open={dialog === "hold"} onOpenChange={closeDialog} />
      <RecallDialog pos={pos} open={dialog === "recall"} onOpenChange={closeDialog} />
      <CouponDialog pos={pos} open={dialog === "coupon"} onOpenChange={closeDialog} />
      <VoidBillDialog pos={pos} open={dialog === "void"} onOpenChange={closeDialog} />
      <BuyerDialog pos={pos} open={dialog === "buyer"} onOpenChange={closeDialog} />
      <PrescriptionDialog pos={pos} open={dialog === "prescription"} onOpenChange={closeDialog} />
      <PriceCheckDialog pos={pos} open={dialog === "price"} onOpenChange={closeDialog} />
      <ReturnDialog
        pos={pos}
        devices={devices}
        open={dialog === "return"}
        onOpenChange={closeDialog}
      />
      <CashDialog
        pos={pos}
        shift={shift}
        devices={devices}
        open={dialog === "cash"}
        onOpenChange={closeDialog}
      />
      <XReportDialog pos={pos} shift={shift} open={dialog === "x"} onOpenChange={closeDialog} />
      {lastPaid && !lastPaid.offline && pos.source.eReceipts ? (
        <EReceiptDialog
          pos={pos}
          eReceipts={pos.source.eReceipts}
          bill={lastPaid}
          hasCustomer={lastPaid.customerName !== null}
          open={dialog === "e-receipt"}
          onOpenChange={closeDialog}
          onDisplayQr={setReceiptQrUrl}
        />
      ) : null}
      {lastPaid && !lastPaid.offline ? (
        <SmsReceiptDialog
          pos={pos}
          bill={lastPaid}
          open={dialog === "sms"}
          onOpenChange={closeDialog}
        />
      ) : null}
      <OfflineBillsDialog
        pos={pos}
        devices={devices}
        open={dialog === "offline"}
        onOpenChange={closeDialog}
      />
      <CloseShiftDialog
        pos={pos}
        shift={shift}
        open={dialog === "close"}
        onOpenChange={closeDialog}
        onClosed={() => void pos.refreshShift()}
      />
      {approval ? (
        <ApprovalDialog
          source={pos.source}
          open
          onOpenChange={(next) => {
            if (!next) {
              setApproval(null);
              focusScan();
            }
          }}
          type={approval.type as OverrideType}
          title="Manager approval"
          description={approval.issue.message}
          details={{ code: approval.issue.code, lineId: approval.issue.lineId ?? null }}
          onApproved={(granted) => {
            pos.applyApproval(approval, granted);
            pos.notify("success", `Approved by ${granted.approvedBy.name}`);
          }}
        />
      ) : null}
    </div>
  );
}

/**
 * The POS (05 §9): opens the cashier's shift if none is open, then the counter. The host gives
 * the data source and the devices; nothing here knows whether it runs in a browser or Electron.
 */
export function PosScreen({
  source,
  devices,
  scale,
  onExit,
  onOpenDisplay,
  onOpenDevices,
  embedded = false,
  exitLabel = "Back office",
}: {
  source: PosDataSource;
  devices: PosDevices;
  scale?: ScaleSetup;
  onExit?: () => void;
  onOpenDisplay?: (channel: string) => void;
  /** The host's printer, scale and scanner set-up (POS-29). */
  onOpenDevices?: () => void;
  /** Inside a host's frame (the desktop's top bar): fill the parent instead of the window. */
  embedded?: boolean;
  /** What leaving the till is called: "Back office" on the web, "Sign out" on the desktop. */
  exitLabel?: string;
}): ReactNode {
  const pos = usePos(source, scale ? { scale } : {});
  if (pos.shift === undefined) {
    return (
      <div
        className={cn(
          "flex flex-col items-center justify-center gap-3 p-6 text-center",
          embedded ? "h-full" : "h-dvh",
        )}
      >
        {pos.shiftError ? (
          <>
            <PosAlert tone="destructive">{pos.shiftError}</PosAlert>
            <PosButton onClick={() => void pos.refreshShift()}>Try again</PosButton>
          </>
        ) : (
          <p className="text-muted-foreground">Opening the counter…</p>
        )}
      </div>
    );
  }
  if (pos.shift === null) {
    return (
      <div className={cn("overflow-y-auto", embedded ? "h-full" : "h-dvh")}>
        <OpenShiftScreen pos={pos} onOpened={(shift) => pos.setShift(shift)} />
        {onExit ? (
          <div className="mx-auto max-w-2xl px-6 pb-6">
            <PosButton variant="ghost" onClick={onExit}>
              <LogOut aria-hidden />
              {exitLabel}
            </PosButton>
          </div>
        ) : null}
      </div>
    );
  }
  return (
    <Counter
      pos={pos}
      devices={devices}
      onExit={onExit}
      onOpenDisplay={onOpenDisplay}
      onOpenDevices={onOpenDevices}
      embedded={embedded}
      exitLabel={exitLabel}
    />
  );
}

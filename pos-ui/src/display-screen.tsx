import { ShoppingBasket } from "lucide-react";
import { useEffect, useState } from "react";
import { openDisplayChannel, type DisplayState } from "./display";
import { cn } from "./ui/cn";
import { PosMoney } from "./ui/money";
import { QrSvg } from "./ui/qr-svg";

/**
 * The customer display (CFD-01…05): dark, large type, the last scanned item highlighted, the
 * running total, then paid and change and a thank-you. No controls (05 §9).
 */
export function CustomerDisplay({ channel }: { channel: string }) {
  const [state, setState] = useState<DisplayState | null>(null);
  useEffect(() => {
    const display = openDisplayChannel(channel);
    const stop = display.subscribe(setState);
    return () => {
      stop();
      display.close();
    };
  }, [channel]);

  const shell = "flex h-dvh flex-col bg-background text-foreground";
  if (!state || state.phase === "idle") {
    return (
      <div
        data-theme="dark"
        className={cn(shell, "items-center justify-center gap-6 p-10 text-center")}
      >
        {state && state.images.length > 0 ? (
          <IdleSlides images={state.images} seconds={state.imageSeconds} logoUrl={state.logoUrl} />
        ) : (
          <>
            {state?.logoUrl ? (
              <Picture src={state.logoUrl} alt={state.shopName} className="max-h-48 max-w-[60vw]" />
            ) : (
              <ShoppingBasket className="size-24 text-primary" aria-hidden />
            )}
            <p className="text-5xl font-semibold">{state?.shopName ?? "Welcome"}</p>
            <p className="text-2xl text-muted-foreground">Welcome — your items will appear here.</p>
          </>
        )}
      </div>
    );
  }
  if (state.phase === "paid") {
    return (
      <div
        data-theme="dark"
        className={cn(shell, "items-center justify-center gap-6 p-10 text-center")}
      >
        <p className="text-4xl text-muted-foreground">
          {state.customerName
            ? `Thank you, ${state.customerName}, for shopping with us`
            : "Thank you for shopping with us"}
        </p>
        <div className="grid grid-cols-3 gap-10 text-left">
          <div>
            <p className="text-xl text-muted-foreground">Total</p>
            <PosMoney value={state.total} className="text-5xl font-bold" />
          </div>
          <div>
            <p className="text-xl text-muted-foreground">Paid</p>
            <PosMoney value={state.paid} className="text-5xl font-bold" />
          </div>
          <div>
            <p className="text-xl text-muted-foreground">Change</p>
            <PosMoney value={state.change} className="text-6xl font-bold text-primary" />
          </div>
        </div>
        {state.changeKept ? (
          <p className="text-2xl">
            <PosMoney value={state.changeKept.amountPaisa} className="font-bold" />{" "}
            {state.changeKept.to === "wallet"
              ? "of your change is kept in your wallet"
              : `of your change is kept as ${state.changeKept.points ?? 0} points`}
          </p>
        ) : null}
        {state.pointsEarned > 0 ? (
          <p className="text-2xl text-muted-foreground">You earned {state.pointsEarned} points</p>
        ) : null}
        {state.receiptQrUrl ? (
          <div className="flex items-center gap-6 rounded-xl border border-border p-6 text-left">
            <QrSvg
              text={state.receiptQrUrl}
              label="QR code for your e-receipt"
              className="size-48 rounded-md bg-paper p-2"
            />
            <div className="flex max-w-sm flex-col gap-2">
              <p className="text-3xl font-semibold">Get your receipt on your phone</p>
              <p className="text-xl text-muted-foreground">
                Scan the code and leave your number or e-mail: we send the receipt by WhatsApp,
                e-mail or SMS.
              </p>
            </div>
          </div>
        ) : null}
        <p className="font-mono text-lg text-muted-foreground">{state.invoiceNo}</p>
      </div>
    );
  }
  const last = state.lines[state.lastIndex] ?? state.lines[state.lines.length - 1];
  return (
    <div data-theme="dark" className={shell}>
      <header className="flex items-center justify-between border-b border-border px-8 py-4">
        <span className="text-2xl font-semibold">{state.shopName}</span>
        {state.customerName ? (
          <span className="text-xl text-muted-foreground">
            {state.customerName}
            {state.points !== null ? ` · ${state.points} points` : ""}
          </span>
        ) : null}
      </header>
      {last ? (
        <div className="flex items-center justify-between gap-6 bg-primary/20 px-8 py-6">
          <span className="min-w-0 truncate text-4xl font-semibold">{last.name}</span>
          <span className="flex items-baseline gap-4 text-3xl">
            <span className="text-muted-foreground">{last.qty} ×</span>
            <PosMoney value={last.unitPrice} className="font-bold" />
          </span>
        </div>
      ) : null}
      <ol className="min-h-0 flex-1 overflow-hidden px-8 py-4 text-2xl">
        {state.lines.slice(-12).map((line, index) => (
          <li key={`${line.name}-${index}`} className="flex flex-col border-b border-border py-2">
            <span className="flex justify-between gap-4">
              <span className="min-w-0 truncate">{line.name}</span>
              <PosMoney value={line.gross} />
            </span>
            <span className="flex justify-between gap-4 text-lg text-muted-foreground">
              <span>
                {line.qty}
                {line.weighed ? ` ${line.unitCode}` : ""} × <PosMoney value={line.unitPrice} />
                {line.weighed ? `/${line.unitCode}` : ""}
                {line.mrp !== null ? (
                  <span className="ml-3">
                    MRP <PosMoney value={line.mrp} className="line-through" />
                  </span>
                ) : null}
              </span>
            </span>
            {line.isReward ? (
              <span className="flex justify-between gap-4 text-lg text-primary">
                <span>Free with the offer · 100% off</span>
                <span>
                  −<PosMoney value={line.gross} />
                </span>
              </span>
            ) : line.discount > 0 ? (
              <span className="flex justify-between gap-4 text-lg text-primary">
                <span>{DISCOUNT_LABELS[line.discountKind ?? "promotion"]}</span>
                <span>
                  −<PosMoney value={line.discount} />
                </span>
              </span>
            ) : null}
          </li>
        ))}
      </ol>
      {state.payTo ? (
        <div className="mx-8 mb-4 flex items-center justify-center gap-8 rounded-lg border border-primary/50 bg-primary/10 px-6 py-4">
          {state.payTo.qrText ? (
            <QrSvg
              text={state.payTo.qrText}
              label={`${state.payTo.method} QR code`}
              className="size-56 rounded-md bg-paper p-2"
            />
          ) : null}
          {state.payTo.qrUrl ? (
            <Picture
              src={state.payTo.qrUrl}
              alt={`${state.payTo.method} QR code`}
              className="size-48 rounded-md bg-paper p-2"
            />
          ) : null}
          <div className="text-center">
            <p className="text-xl text-muted-foreground">
              Pay with {state.payTo.method}
              {state.payTo.number ? ` to ${state.payTo.label}` : ""}
            </p>
            {state.payTo.amountPaisa ? (
              <PosMoney value={state.payTo.amountPaisa} className="block text-5xl font-bold" />
            ) : null}
            {state.payTo.number ? (
              <p className="font-mono text-5xl font-bold tracking-wider">{state.payTo.number}</p>
            ) : (
              <p className="text-3xl font-semibold">Scan the QR code</p>
            )}
          </div>
        </div>
      ) : null}
      <footer className="flex items-end justify-between gap-6 border-t border-border px-8 py-6">
        <div className="text-xl text-muted-foreground">
          {state.savings.total > 0 ? (
            <div className="flex flex-col text-lg">
              {(
                [
                  ["Offers", state.savings.promotion],
                  ["Member price", state.savings.member],
                  ["Coupons", state.savings.coupon],
                  ["Discount", state.savings.manual],
                ] as const
              )
                .filter(([, value]) => value > 0)
                .map(([label, value]) => (
                  <span key={label}>
                    {label} <PosMoney value={value} />
                  </span>
                ))}
              <span className="text-2xl font-semibold text-primary">
                You saved <PosMoney value={state.savings.total} />
              </span>
            </div>
          ) : null}
          <p>
            {state.lines.length} item{state.lines.length === 1 ? "" : "s"}
          </p>
        </div>
        <div className="flex items-end gap-10 text-right">
          {state.paid !== null && state.paid > 0 ? (
            <>
              <div>
                <p className="text-2xl text-muted-foreground">Paid</p>
                <PosMoney value={state.paid} className="text-5xl font-bold" />
              </div>
              {state.change !== null && state.change > 0 ? (
                <div>
                  <p className="text-2xl text-muted-foreground">Change</p>
                  <PosMoney value={state.change} className="text-5xl font-bold text-primary" />
                </div>
              ) : null}
            </>
          ) : null}
          <div>
            <p className="text-2xl text-muted-foreground">Total</p>
            <PosMoney value={state.total} className="text-7xl font-bold" />
          </div>
        </div>
      </footer>
    </div>
  );
}

const DISCOUNT_LABELS = {
  promotion: "Offer",
  member: "Member price",
  coupon: "Coupon",
  manual: "Discount",
} as const;

/** A picture from the shop's files. pos-ui cannot use Next's image component (D-077). */
function Picture({ src, alt, className }: { src: string; alt: string; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- pos-ui must not import Next (D-077)
  return <img src={src} alt={alt} className={cn("object-contain", className)} />;
}

/** CFD-02: the idle pictures one after another, with the logo in a corner. */
function IdleSlides({
  images,
  seconds,
  logoUrl,
}: {
  images: readonly string[];
  seconds: number;
  logoUrl: string | null;
}) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (images.length < 2) return;
    const timer = window.setInterval(
      () => setIndex((current) => (current + 1) % images.length),
      Math.max(3, seconds) * 1000,
    );
    return () => window.clearInterval(timer);
  }, [images.length, seconds]);
  const src = images[index % images.length];
  return (
    <div className="relative flex size-full items-center justify-center">
      {src ? <Picture src={src} alt="" className="max-h-full max-w-full" /> : null}
      {logoUrl ? (
        <Picture src={logoUrl} alt="" className="absolute top-0 left-0 max-h-20 max-w-48" />
      ) : null}
    </div>
  );
}

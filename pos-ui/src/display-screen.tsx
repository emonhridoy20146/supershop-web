import { uuidv7 } from "@supershop/shared";
import { ShoppingBasket } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { openDisplayChannel, type DisplayState } from "./display";
import { itemMs, playOf, type DisplayPlay, type ShownPlaylist } from "./display-ads";
import { cn } from "./ui/cn";
import { PosMoney } from "./ui/money";
import { QrSvg } from "./ui/qr-svg";

/**
 * The customer display (CFD-01…05): dark, large type, the last scanned item highlighted, the
 * running total, then paid and change and a thank-you. No controls (05 §9).
 */
export function CustomerDisplay({ channel }: { channel: string }) {
  const [state, setState] = useState<DisplayState | null>(null);
  const displayRef = useRef<ReturnType<typeof openDisplayChannel> | null>(null);
  useEffect(() => {
    const display = openDisplayChannel(channel);
    displayRef.current = display;
    const stop = display.subscribe(setState);
    return () => {
      stop();
      displayRef.current = null;
      display.close();
    };
  }, [channel]);
  const sendPlay = (play: DisplayPlay) => displayRef.current?.sendPlay(play);

  const shell = "flex h-dvh flex-col bg-background text-foreground";
  if (!state || state.phase === "idle") {
    return (
      <div
        data-theme="dark"
        className={cn(shell, "items-center justify-center gap-6 p-10 text-center")}
      >
        <IdleBody state={state} onPlay={sendPlay} />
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
          {/* A masked name ("Ra*** B***") reads badly in a thank-you: then no name (CFD-08). */}
          {state.customerName && !state.customerName.includes("*")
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
        // The big "just scanned" bar only where there is height to spare; below that the line is
        // marked in the list itself (design pass C1).
        <div className="hidden items-center justify-between gap-6 bg-primary/20 px-8 py-6 [@media(min-height:800px)]:flex">
          <span className="min-w-0 truncate text-4xl font-semibold">{last.name}</span>
          <span className="flex items-baseline gap-4 text-3xl">
            <span className="text-muted-foreground">{last.qty} ×</span>
            <PosMoney value={last.unitPrice} className="font-bold" />
          </span>
        </div>
      ) : null}
      {/* Newest at the bottom and always in view; older lines fade out at the top (C1). */}
      <ol
        aria-label={`${state.lines.length} items`}
        className={cn(
          "flex min-h-0 flex-1 flex-col justify-end overflow-hidden px-8 py-4 text-2xl",
          state.lines.length > 3 &&
            "[mask-image:linear-gradient(to_bottom,transparent,black_4rem)]",
        )}
      >
        {state.lines.slice(-30).map((line, index, shown) => (
          <li
            key={`${line.name}-${index}`}
            className={cn(
              "flex shrink-0 flex-col border-b border-border py-2",
              line === last && shown.length > 1 && "-mx-3 rounded-md bg-primary/15 px-3",
            )}
          >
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
              label={`${state.payTo.label} QR code`}
              className="size-56 rounded-md bg-paper p-2"
            />
          ) : null}
          {state.payTo.qrUrl ? (
            <Picture
              src={state.payTo.qrUrl}
              alt={`${state.payTo.label} QR code`}
              className="size-48 rounded-md bg-paper p-2"
            />
          ) : null}
          <div className="text-center">
            <p className="text-2xl font-semibold">Pay with {state.payTo.label}</p>
            {state.payTo.amountPaisa ? (
              <PosMoney value={state.payTo.amountPaisa} className="block text-5xl font-bold" />
            ) : null}
            {state.payTo.number ? (
              <p className="text-xl text-muted-foreground">
                to{" "}
                <span className="font-mono text-5xl font-bold tracking-wider text-foreground">
                  {state.payTo.number}
                </span>
              </p>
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

/** Between bills: the live ad playlist (CFD-09), else the idle pictures, else a welcome (CFD-02). */
function IdleBody({
  state,
  onPlay,
}: {
  state: (DisplayState & { phase: "idle" }) | null;
  onPlay: (play: DisplayPlay) => void;
}) {
  if (state?.playlist && state.playlist.items.length > 0)
    return <PlaylistSlides playlist={state.playlist} logoUrl={state.logoUrl} onPlay={onPlay} />;
  if (state && state.images.length > 0)
    return (
      <IdleSlides images={state.images} seconds={state.imageSeconds} logoUrl={state.logoUrl} />
    );
  return (
    <>
      {state?.logoUrl ? (
        <Picture src={state.logoUrl} alt={state.shopName} className="max-h-48 max-w-[60vw]" />
      ) : (
        <ShoppingBasket className="size-24 text-primary" aria-hidden />
      )}
      <p className="text-5xl font-semibold">{state?.shopName ?? "Welcome"}</p>
      <p className="text-2xl text-muted-foreground">Welcome — your items will appear here.</p>
      <Clock />
    </>
  );
}

/**
 * CFD-09 (D-196): the live ad playlist, each picture for its seconds. Every picture shown is
 * reported as a play; one cut short (a bill starts, the playlist changes) is reported as not
 * completed, and one up for less than a second not at all.
 */
function PlaylistSlides({
  playlist,
  logoUrl,
  onPlay,
}: {
  playlist: ShownPlaylist;
  logoUrl: string | null;
  onPlay: (play: DisplayPlay) => void;
}) {
  const [step, setStep] = useState(0);
  const item = playlist.items[step % playlist.items.length];
  // The latest reporter in a ref, so a new callback does not restart the picture.
  const report = useRef(onPlay);
  useEffect(() => {
    report.current = onPlay;
  });
  const playlistId = playlist.id;
  // The counter re-sends its state as new objects: follow the picture by id, not identity.
  const itemId = item?.id ?? null;
  const showMs = item ? itemMs(item) : 0;
  useEffect(() => {
    if (!itemId) return;
    const startedAtMs = Date.now();
    let done = false;
    const finish = (completed: boolean) => {
      done = true;
      const play = playOf({
        id: uuidv7(),
        playlistId,
        itemId,
        startedAtMs,
        endedAtMs: Date.now(),
        completed,
      });
      if (play) report.current(play);
    };
    const timer = window.setTimeout(() => {
      finish(true);
      setStep((current) => current + 1);
    }, showMs);
    return () => {
      window.clearTimeout(timer);
      if (!done) finish(false);
    };
  }, [itemId, showMs, playlistId, step]);
  return (
    <div className="relative flex size-full items-center justify-center" data-playlist={playlistId}>
      {item ? (
        <Picture src={item.url} alt={item.title ?? ""} className="max-h-full max-w-full" />
      ) : null}
      {logoUrl ? (
        <Picture src={logoUrl} alt="" className="absolute top-0 left-0 max-h-20 max-w-48" />
      ) : null}
    </div>
  );
}

/** The time and date between bills (design pass C4), Bangladesh time. */
function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(timer);
  }, []);
  const zone = { timeZone: "Asia/Dhaka" } as const;
  return (
    <div className="mt-6 flex flex-col items-center gap-1" aria-hidden>
      <span className="text-7xl font-semibold tabular-nums">
        {now.toLocaleTimeString("en-GB", { ...zone, hour: "2-digit", minute: "2-digit" })}
      </span>
      <span className="text-2xl text-muted-foreground">
        {now.toLocaleDateString("en-GB", {
          ...zone,
          weekday: "long",
          day: "numeric",
          month: "long",
        })}
      </span>
    </div>
  );
}

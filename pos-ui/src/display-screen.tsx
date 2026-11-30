import { ShoppingBasket } from "lucide-react";
import { useEffect, useState } from "react";
import { openDisplayChannel, type DisplayState } from "./display";
import { cn } from "./ui/cn";
import { PosMoney } from "./ui/money";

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
        <ShoppingBasket className="size-24 text-primary" aria-hidden />
        <p className="text-5xl font-semibold">{state?.shopName ?? "Welcome"}</p>
        <p className="text-2xl text-muted-foreground">Welcome — your items will appear here.</p>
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
        {state.pointsEarned > 0 ? (
          <p className="text-2xl text-muted-foreground">You earned {state.pointsEarned} points</p>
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
          <li
            key={`${line.name}-${index}`}
            className="flex justify-between gap-4 border-b border-border py-2"
          >
            <span className="min-w-0 truncate">
              {line.name} <span className="text-muted-foreground">× {line.qty}</span>
              {line.isReward ? <span className="ml-2 text-primary">FREE</span> : null}
            </span>
            <span className="flex flex-col items-end">
              <PosMoney value={line.amount} />
              {line.discount > 0 ? (
                <span className="text-base text-primary">
                  saves <PosMoney value={line.discount} />
                </span>
              ) : null}
            </span>
          </li>
        ))}
      </ol>
      {state.payTo ? (
        <div className="mx-8 mb-4 rounded-lg border border-primary/50 bg-primary/10 px-6 py-4 text-center">
          <p className="text-xl text-muted-foreground">
            Pay with {state.payTo.method} to {state.payTo.label}
          </p>
          <p className="font-mono text-5xl font-bold tracking-wider">{state.payTo.number}</p>
        </div>
      ) : null}
      <footer className="flex items-end justify-between gap-6 border-t border-border px-8 py-6">
        <div className="text-xl text-muted-foreground">
          {state.savings > 0 ? (
            <p className="text-primary">
              You save <PosMoney value={state.savings} />
            </p>
          ) : null}
          <p>{state.lines.length} items</p>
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

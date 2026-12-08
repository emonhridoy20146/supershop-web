import type { DisplayPlay, ShownPlaylist } from "./display-ads";

/**
 * The customer display (CFD-01…05) follows the counter in another window of the same browser
 * through a BroadcastChannel; nothing goes over the network.
 */
export interface DisplayLine {
  readonly name: string;
  readonly qty: string;
  /** "kg", "pc"… — weighed lines read "1.250 kg × ৳80.00/kg" (CFD-06). */
  readonly unitCode: string;
  readonly weighed: boolean;
  readonly unitPrice: number;
  /** The printed MRP beside the selling price when it is higher (CFD-06). */
  readonly mrp: number | null;
  /** What the line costs before its discount. */
  readonly gross: number;
  readonly amount: number;
  readonly discount: number;
  readonly discountKind: "promotion" | "member" | "coupon" | "manual" | null;
  /** A free promotional item: shown as a 100% discount line (CFD-10). */
  readonly isReward: boolean;
}

/** Savings by where they came from, and in all (CFD-07). */
export interface DisplaySavings {
  readonly promotion: number;
  readonly member: number;
  readonly coupon: number;
  readonly manual: number;
  readonly total: number;
}

export type DisplayState =
  | {
      readonly phase: "idle";
      readonly shopName: string;
      /** CFD-02: the branch's display logo and the pictures it rotates through. */
      readonly logoUrl: string | null;
      readonly images: readonly string[];
      readonly imageSeconds: number;
      /** CFD-09: the scheduled ad playlist live now; it plays instead of the idle pictures. */
      readonly playlist?: ShownPlaylist | null;
    }
  | {
      readonly phase: "cart";
      readonly shopName: string;
      readonly lines: readonly DisplayLine[];
      /** Index of the line scanned last (highlighted). */
      readonly lastIndex: number;
      readonly subtotal: number;
      readonly discount: number;
      readonly total: number;
      readonly savings: DisplaySavings;
      /** Masked: the display faces the queue (CFD-08). */
      readonly customerName: string | null;
      readonly points: number | null;
      /** While the cashier takes payment: paid so far and change due (CFD-01). */
      readonly paid: number | null;
      readonly change: number | null;
      /** The merchant number for the method being paid with (CFD-04). */
      readonly payTo: PayTo | null;
    }
  | {
      readonly phase: "paid";
      readonly shopName: string;
      readonly total: number;
      readonly paid: number;
      readonly change: number;
      readonly savings: number;
      readonly pointsEarned: number;
      readonly invoiceNo: string;
      readonly customerName: string | null;
      /** POS-27: change kept for the customer instead of handed back. */
      readonly changeKept?: {
        readonly to: "wallet" | "points";
        readonly amountPaisa: number;
        readonly points: number | null;
      } | null;
      /** POS-33: the page where the customer leaves a number or e-mail for the e-receipt. */
      readonly receiptQrUrl?: string | null;
    };

/** Where the customer pays with a wallet, card or bank (CFD-04). */
export interface PayTo {
  readonly method: string;
  readonly label: string;
  readonly number: string | null;
  /** The merchant QR picture uploaded for this method. */
  readonly qrUrl: string | null;
  /** POS-25: a dynamic Bangla QR of the amount, drawn on the display (EMV payload). */
  readonly qrText?: string | null;
  readonly amountPaisa?: number | null;
}

export function displayChannelName(branchId: string, terminal: string): string {
  return `supershop-pos-display:${branchId}:${terminal}`;
}

/**
 * Sends the counter's state; the display keeps only the latest. The display sends back each ad
 * play (CFD-09), which the counter keeps and uploads.
 */
export function openDisplayChannel(name: string): {
  publish: (state: DisplayState) => void;
  subscribe: (listener: (state: DisplayState) => void) => () => void;
  sendPlay: (play: DisplayPlay) => void;
  onPlay: (listener: (play: DisplayPlay) => void) => () => void;
  close: () => void;
} {
  if (typeof BroadcastChannel === "undefined") {
    return {
      publish: () => undefined,
      subscribe: () => () => undefined,
      sendPlay: () => undefined,
      onPlay: () => () => undefined,
      close: () => undefined,
    };
  }
  const channel = new BroadcastChannel(name);
  let last: DisplayState | null = null;
  const listeners = new Set<(state: DisplayState) => void>();
  const playListeners = new Set<(play: DisplayPlay) => void>();
  channel.onmessage = (event: MessageEvent) => {
    const data = event.data as { kind?: string; state?: DisplayState; play?: DisplayPlay };
    if (data.kind === "state" && data.state)
      listeners.forEach((listener) => listener(data.state as DisplayState));
    if (data.kind === "play" && data.play)
      playListeners.forEach((listener) => listener(data.play as DisplayPlay));
    // A display that opens later asks for the current state.
    if (data.kind === "hello" && last) channel.postMessage({ kind: "state", state: last });
  };
  return {
    publish: (state) => {
      last = state;
      channel.postMessage({ kind: "state", state });
    },
    subscribe: (listener) => {
      listeners.add(listener);
      channel.postMessage({ kind: "hello" });
      return () => listeners.delete(listener);
    },
    sendPlay: (play) => channel.postMessage({ kind: "play", play }),
    onPlay: (listener) => {
      playListeners.add(listener);
      return () => playListeners.delete(listener);
    },
    close: () => channel.close(),
  };
}

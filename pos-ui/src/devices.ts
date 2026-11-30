import type { ReceiptDto } from "@supershop/shared";

/**
 * The counter's hardware, supplied by the host (POS-08, POS-17, POS-20, POS-29): the web prints
 * through the browser, the desktop through ESC/POS.
 */
export interface PosDevices {
  /** `receiptLinkPath`: the online receipt, printed as a QR code when the branch wants it. */
  printReceipt(
    receipt: ReceiptDto,
    options?: { readonly receiptLinkPath?: string | null },
  ): Promise<void> | void;
  /** Kicks the cash drawer open; a no-op where there is no drawer. */
  openDrawer(): Promise<void> | void;
}

let context: AudioContext | null = null;

/** Short distinct tones for a good and a failed scan (05 §9); silent where audio is blocked. */
export function beep(kind: "ok" | "error", muted: boolean): void {
  if (muted || typeof window === "undefined" || typeof window.AudioContext === "undefined") return;
  try {
    context ??= new window.AudioContext();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = kind === "ok" ? "sine" : "square";
    oscillator.frequency.value = kind === "ok" ? 1320 : 220;
    gain.gain.value = 0.08;
    oscillator.connect(gain).connect(context.destination);
    const length = kind === "ok" ? 0.07 : 0.25;
    oscillator.start();
    oscillator.stop(context.currentTime + length);
  } catch {
    // Audio is a nicety; never let it break a scan.
  }
}

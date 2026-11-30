"use client";

import { normalizeScannedCode } from "@supershop/shared";
import { parseScaleReading, type ScaleReading } from "@supershop/pos-ui";

/**
 * POS-29: counter hardware in Chromium. A receipt printer and a scale on Web Serial (USB-serial
 * or RS-232 adapters), and a barcode scanner in HID POS mode on WebHID. Keyboard-mode scanners
 * need nothing: they type into the scan box. The browser asks the cashier to pick each device
 * once; Chromium remembers the permission and the POS reconnects to it on the next visit.
 */

// The parts of Web Serial and WebHID the POS uses (not in TypeScript's DOM library yet).
interface PortInfo {
  readonly usbVendorId?: number;
  readonly usbProductId?: number;
}
interface SerialPortLike {
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readonly readable: ReadableStream<Uint8Array> | null;
  readonly writable: WritableStream<Uint8Array> | null;
  getInfo(): PortInfo;
}
interface SerialLike {
  requestPort(options?: object): Promise<SerialPortLike>;
  getPorts(): Promise<SerialPortLike[]>;
}
interface HidInputReportEvent extends Event {
  readonly data: DataView;
}
interface HidDeviceLike {
  readonly opened: boolean;
  readonly productName: string;
  readonly vendorId: number;
  readonly productId: number;
  open(): Promise<void>;
  close(): Promise<void>;
  addEventListener(type: "inputreport", listener: (event: HidInputReportEvent) => void): void;
  removeEventListener(type: "inputreport", listener: (event: HidInputReportEvent) => void): void;
}
interface HidLike {
  requestDevice(options: { filters: object[] }): Promise<HidDeviceLike[]>;
  getDevices(): Promise<HidDeviceLike[]>;
}

function serial(): SerialLike | null {
  return typeof navigator !== "undefined" && "serial" in navigator
    ? (navigator as Navigator & { serial: SerialLike }).serial
    : null;
}
function hid(): HidLike | null {
  return typeof navigator !== "undefined" && "hid" in navigator
    ? (navigator as Navigator & { hid: HidLike }).hid
    : null;
}

export interface HardwareState {
  readonly supported: { readonly serial: boolean; readonly hid: boolean };
  readonly printer: string | null;
  readonly scale: string | null;
  readonly scanner: string | null;
  readonly lastWeight: ScaleReading | null;
}

const ROLE_KEY = "supershop.pos.devices";
type Role = "printer" | "scale";

function idOf(info: PortInfo): string | null {
  return info.usbVendorId !== undefined && info.usbProductId !== undefined
    ? `${info.usbVendorId}:${info.usbProductId}`
    : null;
}

function savedRoles(): Partial<Record<Role, string>> {
  try {
    return JSON.parse(window.localStorage.getItem(ROLE_KEY) ?? "{}") as Partial<
      Record<Role, string>
    >;
  } catch {
    return {};
  }
}

function saveRole(role: Role, id: string | null) {
  try {
    const roles = savedRoles();
    if (id) roles[role] = id;
    else delete roles[role];
    window.localStorage.setItem(ROLE_KEY, JSON.stringify(roles));
  } catch {
    // Reconnecting next time is a convenience.
  }
}

/** HID POS scanners send the code in input reports: [length, bytes…] (usage page 0x8C). */
export function hidReportText(data: DataView): string {
  const length = data.byteLength > 0 ? data.getUint8(0) : 0;
  const end = length > 0 && length < data.byteLength ? length + 1 : data.byteLength;
  let text = "";
  for (let index = 1; index < end; index += 1) {
    const byte = data.getUint8(index);
    if (byte >= 0x20 && byte < 0x7f) text += String.fromCharCode(byte);
    else if (byte === 0x1d) text += "\u001d";
  }
  return text;
}

class CounterHardware {
  private printerPort: SerialPortLike | null = null;
  private scalePort: SerialPortLike | null = null;
  private scaleReader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private scanner: HidDeviceLike | null = null;
  private scanText = "";
  private readonly scanListeners = new Set<(code: string) => void>();
  private readonly listeners = new Set<() => void>();
  private state: HardwareState = {
    supported: { serial: false, hid: false },
    printer: null,
    scale: null,
    scanner: null,
    lastWeight: null,
  };
  private lastWeightAt = 0;
  private started = false;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  snapshot = () => this.state;
  private set(patch: Partial<HardwareState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((listener) => listener());
  }

  /** Reconnects to devices this browser was allowed to use before. */
  async start() {
    if (this.started || typeof window === "undefined") return;
    this.started = true;
    this.set({ supported: { serial: serial() !== null, hid: hid() !== null } });
    const roles = savedRoles();
    const ports =
      (await serial()
        ?.getPorts()
        .catch(() => [])) ?? [];
    for (const port of ports) {
      const id = idOf(port.getInfo());
      if (id && id === roles.printer) await this.usePrinter(port).catch(() => undefined);
      else if (id && id === roles.scale) await this.useScale(port).catch(() => undefined);
    }
    const devices =
      (await hid()
        ?.getDevices()
        .catch(() => [])) ?? [];
    if (devices[0]) await this.useScanner(devices[0]).catch(() => undefined);
  }

  // Printer -------------------------------------------------------------------------------------
  async connectPrinter(baudRate = 9600) {
    const api = serial();
    if (!api) throw new Error("This browser cannot reach serial devices; use Chrome or Edge");
    await this.usePrinter(await api.requestPort(), baudRate);
  }
  private async usePrinter(port: SerialPortLike, baudRate = 9600) {
    if (!port.writable) await port.open({ baudRate });
    this.printerPort = port;
    saveRole("printer", idOf(port.getInfo()));
    this.set({ printer: `Serial printer ${idOf(port.getInfo()) ?? ""}`.trim() });
  }
  async disconnectPrinter() {
    await this.printerPort?.close().catch(() => undefined);
    this.printerPort = null;
    saveRole("printer", null);
    this.set({ printer: null });
  }
  hasPrinter() {
    return this.printerPort !== null;
  }
  async write(bytes: Uint8Array) {
    const writable = this.printerPort?.writable;
    if (!writable) throw new Error("The receipt printer is not connected");
    const writer = writable.getWriter();
    try {
      await writer.write(bytes);
    } finally {
      writer.releaseLock();
    }
  }

  // Scale ---------------------------------------------------------------------------------------
  async connectScale(baudRate = 9600) {
    const api = serial();
    if (!api) throw new Error("This browser cannot reach serial devices; use Chrome or Edge");
    await this.useScale(await api.requestPort(), baudRate);
  }
  private async useScale(port: SerialPortLike, baudRate = 9600) {
    if (!port.readable) await port.open({ baudRate });
    this.scalePort = port;
    saveRole("scale", idOf(port.getInfo()));
    this.set({ scale: `Serial scale ${idOf(port.getInfo()) ?? ""}`.trim() });
    void this.readScaleLines(port);
  }
  private async readScaleLines(port: SerialPortLike) {
    const readable = port.readable;
    if (!readable) return;
    const reader = readable.getReader();
    this.scaleReader = reader;
    const decoder = new TextDecoder();
    let buffer = "";
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split(/[\r\n]+/);
        buffer = parts.pop() ?? "";
        for (const part of parts) {
          const reading = parseScaleReading(part);
          if (reading) {
            this.lastWeightAt = Date.now();
            this.set({ lastWeight: reading });
          }
        }
      }
    } catch {
      // The scale was unplugged or closed.
    } finally {
      reader.releaseLock();
      if (this.scaleReader === reader) this.scaleReader = null;
    }
  }
  async disconnectScale() {
    await this.scaleReader?.cancel().catch(() => undefined);
    await this.scalePort?.close().catch(() => undefined);
    this.scalePort = null;
    saveRole("scale", null);
    this.set({ scale: null, lastWeight: null });
  }
  hasScale() {
    return this.scalePort !== null;
  }
  /** The latest settled weight; asks scales in request mode (ENQ) and waits up to 2 seconds. */
  readScale = async (): Promise<ScaleReading | null> => {
    if (!this.scalePort) return null;
    const asked = Date.now();
    const writable = this.scalePort.writable;
    if (writable && Date.now() - this.lastWeightAt > 500) {
      const writer = writable.getWriter();
      await writer.write(Uint8Array.from([0x05])).catch(() => undefined);
      writer.releaseLock();
    }
    while (Date.now() - asked < 2000) {
      const reading = this.state.lastWeight;
      if (reading && reading.stable && this.lastWeightAt >= asked - 1000) return reading;
      await new Promise((resolve) => window.setTimeout(resolve, 100));
    }
    return this.state.lastWeight;
  };

  // Scanner (HID POS) ---------------------------------------------------------------------------
  async connectScanner() {
    const api = hid();
    if (!api) throw new Error("This browser cannot reach HID scanners; use Chrome or Edge");
    const [device] = await api.requestDevice({ filters: [{ usagePage: 0x8c }] });
    if (!device) return;
    await this.useScanner(device);
  }
  private onReport = (event: HidInputReportEvent) => {
    this.scanText += hidReportText(event.data);
    // A short report ends the code; a full one means more is coming.
    if (event.data.byteLength === 0 || event.data.getUint8(0) < event.data.byteLength - 1) {
      const code = normalizeScannedCode(this.scanText);
      this.scanText = "";
      if (code) this.scanListeners.forEach((listener) => listener(code));
    }
  };
  private async useScanner(device: HidDeviceLike) {
    if (!device.opened) await device.open();
    device.addEventListener("inputreport", this.onReport);
    this.scanner = device;
    this.set({ scanner: device.productName || "HID scanner" });
  }
  async disconnectScanner() {
    this.scanner?.removeEventListener("inputreport", this.onReport);
    await this.scanner?.close().catch(() => undefined);
    this.scanner = null;
    this.set({ scanner: null });
  }
  onScan = (listener: (code: string) => void) => {
    this.scanListeners.add(listener);
    return () => {
      this.scanListeners.delete(listener);
    };
  };
}

/** One set of devices per browser tab. */
export const counterHardware = new CounterHardware();

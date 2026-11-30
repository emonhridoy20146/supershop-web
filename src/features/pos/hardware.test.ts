import { describe, expect, it, vi } from "vitest";

function fakePort(lines: string[] = []) {
  let opened = false;
  const written: number[] = [];
  return {
    written,
    getInfo: () => ({ usbVendorId: 1, usbProductId: Math.floor(Math.random() * 1000) }),
    open: vi.fn(async () => {
      opened = true;
    }),
    close: vi.fn(async () => {
      opened = false;
    }),
    get writable() {
      return opened
        ? new WritableStream<Uint8Array>({
            write(chunk) {
              written.push(...chunk);
            },
          })
        : null;
    },
    get readable() {
      if (!opened) return null;
      const encoder = new TextEncoder();
      return new ReadableStream<Uint8Array>({
        start(controller) {
          for (const line of lines) controller.enqueue(encoder.encode(line));
        },
      });
    },
  };
}

describe("counter hardware", () => {
  it("connects a printer, tells subscribers and writes to it", async () => {
    const port = fakePort();
    Object.defineProperty(navigator, "serial", {
      configurable: true,
      value: { requestPort: async () => port, getPorts: async () => [] },
    });
    const { counterHardware } = await import("./hardware");
    const seen: (string | null)[] = [];
    counterHardware.subscribe(() => seen.push(counterHardware.snapshot().printer));
    await counterHardware.connectPrinter();
    expect(counterHardware.snapshot().printer).not.toBeNull();
    expect(seen.at(-1)).not.toBeNull();
    await counterHardware.write(Uint8Array.from([1, 2, 3]));
    expect(port.written).toEqual([1, 2, 3]);
  });

  it("reads the settled weight from a scale", async () => {
    const port = fakePort(["US,GS,+  1.200kg\r\n", "ST,GS,+  1.250kg\r\n"]);
    Object.defineProperty(navigator, "serial", {
      configurable: true,
      value: { requestPort: async () => port, getPorts: async () => [] },
    });
    const { counterHardware } = await import("./hardware");
    await counterHardware.connectScale();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(await counterHardware.readScale()).toEqual({ qtyMilli: 1250, stable: true });
  });
});

describe("HID POS scanner reports", () => {
  it("reads the length-prefixed code and keeps the GS separator", async () => {
    const { hidReportText } = await import("./hardware");
    const bytes = [13, ...[..."8901234567893"].map((char) => char.charCodeAt(0)), 0, 0];
    expect(hidReportText(new DataView(Uint8Array.from(bytes).buffer))).toBe("8901234567893");
    const gs1 = [5, 0x30, 0x31, 0x1d, 0x31, 0x30];
    expect(hidReportText(new DataView(Uint8Array.from(gs1).buffer))).toBe("01\u001d10");
  });
});

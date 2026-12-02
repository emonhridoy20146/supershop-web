"use client";

import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

interface DetectedBarcode {
  readonly rawValue: string;
}
interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<DetectedBarcode[]>;
}
type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorLike;

/** The browser's barcode reader (Chrome on Android has it); null where there is none. */
function detectorCtor(): BarcodeDetectorCtor | null {
  if (typeof window === "undefined") return null;
  const ctor: unknown = Reflect.get(window, "BarcodeDetector");
  return typeof ctor === "function" ? (ctor as BarcodeDetectorCtor) : null;
}

/** Whether this browser can read barcodes with the camera (BarcodeDetector + getUserMedia). */
export function cameraScanSupported(): boolean {
  return (
    detectorCtor() !== null &&
    typeof navigator !== "undefined" &&
    typeof navigator.mediaDevices?.getUserMedia === "function"
  );
}

/** Formats on shelf labels, bin labels and product packs in Bangladesh. */
const FORMATS = [
  "code_128",
  "ean_13",
  "ean_8",
  "upc_a",
  "upc_e",
  "code_39",
  "qr_code",
  "data_matrix",
];

/**
 * Reads one barcode with the back camera and hands it over, then stops the camera. The camera
 * runs only while this is on screen.
 */
export function CameraScanner({
  onCode,
  onClose,
}: {
  onCode: (code: string) => void;
  onClose: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  // Shown only after a tap in the browser, so reading the browser here is safe.
  const [problem, setProblem] = useState<string | null>(() =>
    detectorCtor()
      ? null
      : "This browser cannot read barcodes with the camera. Use a scanner or type it.",
  );
  const [ready, setReady] = useState(false);
  const handler = useRef(onCode);
  useEffect(() => {
    handler.current = onCode;
  }, [onCode]);

  useEffect(() => {
    const Detector = detectorCtor();
    if (!Detector) return;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;
    const stop = () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
    const detector = new Detector({ formats: FORMATS });
    const tick = async () => {
      if (stopped || !video.current) return;
      try {
        if (video.current.readyState >= 2) {
          const found = await detector.detect(video.current);
          const code = found.find((entry) => entry.rawValue.trim())?.rawValue.trim();
          if (code && !stopped) {
            stop();
            handler.current(code);
            return;
          }
        }
      } catch {
        // A frame that cannot be read; try the next one.
      }
      timer = setTimeout(() => void tick(), 200);
    };
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false })
      .then(async (media) => {
        if (stopped) {
          media.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = media;
        if (video.current) {
          video.current.srcObject = media;
          await video.current.play().catch(() => undefined);
        }
        setReady(true);
        void tick();
      })
      .catch((error: unknown) => {
        setProblem(
          error instanceof DOMException && error.name === "NotAllowedError"
            ? "The camera is blocked. Allow it for this site in the browser settings, or use a scanner."
            : "The camera could not start. Use a scanner or type the code.",
        );
      });
    return stop;
  }, []);

  return (
    <div className="flex flex-col gap-2 rounded-xl border bg-card p-3">
      <div className="flex items-center justify-between gap-2">
        <p role="status" className="text-sm text-muted-foreground">
          {problem ?? (ready ? "Point the camera at the barcode." : "Starting the camera…")}
        </p>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Close camera"
          onClick={onClose}
        >
          <X aria-hidden />
        </Button>
      </div>
      {problem ? null : (
        <video
          ref={video}
          muted
          playsInline
          aria-label="Camera view"
          className="aspect-[4/3] w-full rounded-lg bg-muted object-cover"
        />
      )}
    </div>
  );
}

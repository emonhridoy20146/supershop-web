"use client";

import { Camera, ScanLine } from "lucide-react";
import { useRef, useState, useSyncExternalStore } from "react";
import { CameraScanner, cameraScanSupported } from "@/components/camera-scanner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/cn";

const noSubscription = () => () => undefined;

/**
 * The handheld's scan box (05 §6): a hardware ("wedge") scanner types the code and presses Enter
 * into the focused field; the camera button reads it with the phone instead. Typing works too.
 */
export function ScanField({
  id,
  label,
  placeholder,
  onCode,
  busy = false,
  message,
  tone = "neutral",
  autoFocus = true,
}: {
  id: string;
  label: string;
  placeholder: string;
  onCode: (code: string) => void;
  busy?: boolean;
  /** What the last scan did ("No bin X-1"), read out to screen readers. */
  message?: string | null;
  tone?: "neutral" | "error";
  autoFocus?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState("");
  const [camera, setCamera] = useState(false);
  // Known only in the browser; the server render shows no camera button.
  const canCamera = useSyncExternalStore(noSubscription, cameraScanSupported, () => false);
  const submit = (code: string) => {
    const trimmed = code.trim();
    if (!trimmed || busy) return;
    setValue("");
    onCode(trimmed);
    input.current?.focus();
  };
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <ScanLine
            className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            ref={input}
            id={id}
            value={value}
            autoFocus={autoFocus}
            data-scan-field
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            enterKeyHint="go"
            placeholder={placeholder}
            aria-busy={busy || undefined}
            aria-describedby={message ? `${id}-message` : undefined}
            className="h-14 pl-11 font-mono text-lg"
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                submit(value);
              }
            }}
          />
        </div>
        {canCamera ? (
          <Button
            type="button"
            variant="outline"
            className="h-14 w-14 shrink-0"
            aria-label={camera ? "Close camera" : "Scan with the camera"}
            aria-pressed={camera}
            onClick={() => setCamera((open) => !open)}
          >
            <Camera aria-hidden />
          </Button>
        ) : null}
      </div>
      {camera ? (
        <CameraScanner
          onCode={(code) => {
            setCamera(false);
            submit(code);
          }}
          onClose={() => setCamera(false)}
        />
      ) : null}
      <p
        id={`${id}-message`}
        role="status"
        className={cn(
          "min-h-5 text-sm",
          tone === "error" ? "text-destructive-strong" : "text-muted-foreground",
        )}
      >
        {message ?? ""}
      </p>
    </div>
  );
}

import { WifiOff } from "lucide-react";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Offline" };

/**
 * Shown by the staff service worker when a handheld screen cannot load (no network). Static, no
 * session: it is cached at install and must open with nothing else.
 */
export default function Page() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-muted/30 px-6 text-center">
      <span className="grid size-14 place-content-center rounded-full bg-muted text-muted-foreground">
        <WifiOff className="size-7" aria-hidden />
      </span>
      <h1 className="text-xl font-semibold">No connection</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        This screen needs the network. Move to where the signal is better, then pull down to try
        again. Work you already entered on a screen stays on the handheld.
      </p>
    </main>
  );
}

"use client";

import { RouteError } from "@/components/route-error";
import "./globals.css";

/** When even the root layout fails: its own document, light theme (Next.js global-error). */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en" data-theme="light">
      <body className="min-h-dvh bg-background text-foreground">
        <title>Something went wrong · Howlader Supershop</title>
        <main>
          <RouteError error={error} retry={retry} homeHref="/" homeLabel="Start again" />
        </main>
      </body>
    </html>
  );
}

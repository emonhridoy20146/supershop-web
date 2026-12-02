"use client";

import { AlertTriangle, RotateCw } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

/** The reference to quote to support: the server's error digest, when there is one. */
export function errorReference(error: unknown): string | null {
  if (typeof error === "object" && error !== null && "digest" in error) {
    const digest = (error as { digest?: unknown }).digest;
    return typeof digest === "string" && digest ? digest : null;
  }
  return null;
}

/**
 * What a page shows when it fails to render (Next.js `error.js`): the rest of the app keeps
 * working, the page can be tried again, and the reference ties it to the server log (05 §7).
 */
export function RouteError({
  error,
  retry,
  homeHref,
  homeLabel,
}: {
  error: unknown;
  retry: () => void;
  homeHref: string;
  homeLabel: string;
}) {
  useEffect(() => {
    // Shown in the browser console for whoever is looking into it; no data of the page.
    console.error(error);
  }, [error]);
  const reference = errorReference(error);
  return (
    <div role="alert" className="flex flex-col items-center gap-3 px-4 py-16 text-center">
      <span className="grid size-12 place-content-center rounded-full bg-destructive-soft text-destructive-strong">
        <AlertTriangle className="size-6" aria-hidden />
      </span>
      <div className="flex max-w-md flex-col gap-1">
        <h1 className="text-lg font-semibold">This page ran into a problem</h1>
        <p className="text-sm text-muted-foreground">
          Nothing was lost. Try again; if it keeps happening, tell the owner or support
          {reference ? " and give them the reference below" : ""}.
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={() => retry()}>
          <RotateCw aria-hidden />
          Try again
        </Button>
        <Button variant="outline" asChild>
          <Link href={homeHref}>{homeLabel}</Link>
        </Button>
      </div>
      {reference ? (
        <p className="font-mono text-xs text-muted-foreground">Reference {reference}</p>
      ) : null}
    </div>
  );
}

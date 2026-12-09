"use client";

import { AlertTriangle, Inbox, Lock, RotateCw, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";

/** Empty: an icon, one sentence, and the primary action (05 §7). */
export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
  className,
  as: Title = "p",
}: {
  icon?: LucideIcon;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  /** "h1" when the empty state is the whole page (a public link that no longer opens). */
  as?: "p" | "h1" | "h2";
}) {
  return (
    <div className={cn("flex flex-col items-center gap-3 px-4 py-12 text-center", className)}>
      <span className="grid size-12 place-content-center rounded-full bg-muted text-muted-foreground">
        <Icon className="size-6" aria-hidden />
      </span>
      <div className="flex max-w-sm flex-col gap-1">
        <Title className="font-medium">{title}</Title>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

const HTTP_NOT_FOUND = 404;
const HTTP_UNAVAILABLE = 503;

function headingOf(error: ApiError | null, forbidden: boolean, networkRefused: boolean): string {
  if (networkRefused) return "This network is not allowed";
  if (forbidden) return "You do not have access to this";
  if (error?.status === HTTP_NOT_FOUND) return "Not found";
  if (error?.status === HTTP_UNAVAILABLE) return "Temporarily unavailable";
  return "Something went wrong";
}

/** Error: what went wrong in plain words, a retry button, and the request id (05 §7). */
export function ErrorState({
  error,
  onRetry,
  title,
  className,
}: {
  error: unknown;
  onRetry?: () => void;
  title?: string;
  className?: string;
}) {
  const apiError = error instanceof ApiError ? error : null;
  // 06 §12a: refused for the network, not the person; trying again from the office network works.
  const networkRefused = apiError?.rule === "IP_NOT_ALLOWED";
  const forbidden = apiError?.status === 403 && !networkRefused;
  const Icon = forbidden || networkRefused ? Lock : AlertTriangle;
  const heading = title ?? headingOf(apiError, forbidden, networkRefused);
  const message =
    apiError?.message ?? "The page could not be loaded. Check the connection and try again.";
  return (
    <div
      role="alert"
      className={cn("flex flex-col items-center gap-3 px-4 py-12 text-center", className)}
    >
      <span className="grid size-12 place-content-center rounded-full bg-destructive-soft text-destructive-strong">
        <Icon className="size-6" aria-hidden />
      </span>
      <div className="flex max-w-md flex-col gap-1">
        <p className="font-medium">{heading}</p>
        <p className="text-sm text-muted-foreground">{message}</p>
      </div>
      {onRetry && !forbidden ? (
        <Button variant="outline" onClick={onRetry}>
          <RotateCw aria-hidden />
          Try again
        </Button>
      ) : null}
      {apiError?.requestId ? (
        <p className="font-mono text-xs text-muted-foreground">Reference {apiError.requestId}</p>
      ) : null}
    </div>
  );
}

/** Loading placeholder shaped like a page: title, toolbar, rows (never a lone spinner). */
export function PageSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Loading">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      <Skeleton className="h-10 w-full" />
      <div className="flex flex-col gap-3">
        {Array.from({ length: rows }, (_, index) => (
          <Skeleton key={index} className="h-12 w-full" />
        ))}
      </div>
    </div>
  );
}

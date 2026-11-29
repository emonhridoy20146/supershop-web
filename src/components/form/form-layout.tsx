"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

/**
 * Asks before leaving a form with unsaved changes (05 §6 FormLayout): the browser prompt on
 * reload or close, and a dialog for links inside the app.
 */
export function useUnsavedChangesGuard(dirty: boolean) {
  const router = useRouter();
  const [target, setTarget] = useState<string | null>(null);

  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    const onClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey
      )
        return;
      const link = (event.target as HTMLElement | null)?.closest("a[href]");
      if (
        !(link instanceof HTMLAnchorElement) ||
        link.target === "_blank" ||
        link.origin !== window.location.origin
      )
        return;
      if (link.pathname === window.location.pathname && link.search === window.location.search)
        return;
      event.preventDefault();
      event.stopPropagation();
      setTarget(`${link.pathname}${link.search}${link.hash}`);
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);

  const dialog = (
    <ConfirmDialog
      open={target !== null}
      onOpenChange={(open) => !open && setTarget(null)}
      title="Leave without saving?"
      description="Your changes on this page will be lost."
      confirmLabel="Leave page"
      destructive
      onConfirm={() => {
        const next = target;
        setTarget(null);
        if (next) router.push(next);
      }}
    />
  );
  return dialog;
}

/** A titled group of fields: one column on phones, two from 768 px (05 §5). */
export function FormSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-4 border-b pb-6 last:border-b-0 last:pb-0">
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold">{title}</h2>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">{children}</div>
    </section>
  );
}

/**
 * The standard form frame: max width 960 px, sections, and a save bar that sticks to the bottom
 * on phones. Submit is disabled while saving; typed data is never lost on an error (05 §7).
 */
export function FormLayout({
  onSubmit,
  dirty,
  pending,
  submitLabel,
  onCancel,
  error,
  children,
  className,
  stickyActions = false,
}: {
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  dirty: boolean;
  pending: boolean;
  submitLabel: string;
  onCancel?: () => void;
  error?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Keep the save bar in view on every width (very long forms). */
  stickyActions?: boolean;
}) {
  const guard = useUnsavedChangesGuard(dirty && !pending);
  return (
    <form onSubmit={onSubmit} noValidate className={cn("flex max-w-240 flex-col gap-6", className)}>
      {error}
      {children}
      <div
        className={cn(
          "sticky bottom-16 z-20 -mx-4 flex justify-end gap-2 border-t bg-background/95 px-4 py-3 backdrop-blur",
          stickyActions && dirty
            ? "md:bottom-0 md:mx-0 md:px-0"
            : "md:static md:mx-0 md:border-0 md:bg-transparent md:p-0",
        )}
      >
        {onCancel ? (
          <Button variant="outline" onClick={onCancel} disabled={pending}>
            Cancel
          </Button>
        ) : null}
        <Button type="submit" disabled={pending || !dirty} aria-busy={pending}>
          {pending ? "Saving…" : submitLabel}
        </Button>
      </div>
      {guard}
    </form>
  );
}

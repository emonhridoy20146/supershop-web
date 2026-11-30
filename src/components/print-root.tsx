"use client";

import type { ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * What a screen prints (labels, receipts): rendered into a root of its own at the end of the
 * body, hidden on screen; when printing, everything else is hidden (globals.css). `page` and
 * `margin` become the CSS `@page` rule.
 */
export function PrintRoot({
  page,
  margin,
  children,
}: {
  page: string;
  margin: string;
  children: ReactNode;
}) {
  if (typeof document === "undefined") return null;
  return createPortal(
    <div data-print-root="">
      <style>{`@page { size: ${page}; margin: ${margin}; }`}</style>
      {children}
    </div>,
    document.body,
  );
}

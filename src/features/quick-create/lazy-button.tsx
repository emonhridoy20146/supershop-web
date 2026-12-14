"use client";

import { lazy, Suspense, type ComponentProps } from "react";

const Button = lazy(async () => ({
  default: (await import("./quick-create-button")).QuickCreateButton,
}));

/**
 * The "+" for a form's own selects (a product's brand, category, unit). It loads on demand, so a
 * form page pays nothing for it until it renders (05 §6a, §11).
 */
export function LazyQuickCreateButton(props: ComponentProps<typeof Button>) {
  return (
    <Suspense fallback={null}>
      <Button {...props} />
    </Suspense>
  );
}

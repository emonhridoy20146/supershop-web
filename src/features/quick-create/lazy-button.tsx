"use client";

import { lazy, Suspense, type ComponentProps, type ReactNode } from "react";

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

/**
 * A form's select with its "+" beside it (05 §6a): `onCreated` receives the new record, whose id
 * the select then takes. The list behind the select refreshes when the record is saved.
 */
export function WithQuickCreate({
  entity,
  onCreated,
  children,
}: {
  entity: ComponentProps<typeof Button>["entity"];
  onCreated: ComponentProps<typeof Button>["onCreated"];
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <div className="min-w-0 flex-1">{children}</div>
      <LazyQuickCreateButton entity={entity} onCreated={onCreated} />
    </div>
  );
}

import type { Permission } from "@supershop/shared";

/**
 * Names of the permissions that pages outside the settings name in a sentence ("needs the …
 * permission"), written out so those pages do not load the whole permission catalogue (11 kB
 * gzip) for one line. `permission-names.test.ts` keeps each equal to the catalogue's label.
 */
export const PERMISSION_NAMES = {
  "stock.adjust.approve": "Approve stock adjustments above the approval threshold",
  "supplier_payment.view": "View supplier payments and ledgers",
} as const satisfies Partial<Record<Permission, string>>;

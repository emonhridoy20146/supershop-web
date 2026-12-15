import { QUICK_CREATE_NOUN, QUICK_CREATE_PERMISSION, type QuickCreateEntity } from "./core";

export {
  MAX_QUICK_CREATE_DEPTH,
  quickCreateVisible,
  QUICK_CREATE_PERMISSION,
  type QuickCreateEntity,
} from "./core";

/** What a quick-create hands back to the picker that asked for it. */
export type { QuickCreatedRef as QuickCreated } from "./core";

/**
 * Records that can be created from a picker with the "+" button (05 §6a). Each opens the
 * record's own full create form in a dialog — never a cut-down version (hard rule 2).
 */
export const QUICK_CREATE: Readonly<
  Record<QuickCreateEntity, { readonly noun: string; readonly permission: string }>
> = Object.fromEntries(
  (Object.keys(QUICK_CREATE_NOUN) as QuickCreateEntity[]).map((entity) => [
    entity,
    { noun: QUICK_CREATE_NOUN[entity], permission: QUICK_CREATE_PERMISSION[entity] },
  ]),
) as Record<QuickCreateEntity, { readonly noun: string; readonly permission: string }>;

/** Page-sized forms get a wide dialog with its own title; the others bring their own. */
export const PAGE_FORMS: ReadonlySet<QuickCreateEntity> = new Set([
  "product",
  "supplier",
  "customer",
]);

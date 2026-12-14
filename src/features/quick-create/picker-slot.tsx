"use client";

import { toast } from "sonner";
import type { QuickCreatePick } from "@/components/entity-picker";
import { QuickCreateButton } from "./quick-create-button";
import type { QuickCreated } from "./entities";

/**
 * The "+" beside an EntityPicker (05 §6a). Loaded on demand so a picker costs its page nothing
 * until it renders (05 §11): it creates the record, finds it in the picker's own search and
 * chooses it. A record the picker cannot list (another branch, a filter) is reported instead.
 */
export function PickerCreateSlot<T>({
  create,
  initialText,
  search,
  getKey,
  onChange,
}: {
  create: QuickCreatePick;
  initialText: string | undefined;
  search: (query: string) => Promise<readonly T[]>;
  getKey: (item: T) => string;
  onChange: (item: T) => void;
}) {
  const pickCreated = async (created: QuickCreated) => {
    const key = create.key?.(created) ?? created.id;
    const found = (await search(created.label)).find((item) => getKey(item) === key);
    if (found) onChange(found);
    else toast.info(`${created.label} was added; it does not fit this list, so it was not chosen.`);
  };
  return (
    <QuickCreateButton
      entity={create.entity}
      initialText={initialText}
      onCreated={(created) => void pickCreated(created)}
    />
  );
}

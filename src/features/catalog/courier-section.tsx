"use client";

import {
  COURIER_HAZARD_LABELS,
  COURIER_HAZARDS,
  STORAGE_CONDITIONS,
  type ProductDto,
} from "@supershop/shared";
import Link from "next/link";
import { type Control, Controller, useWatch } from "react-hook-form";
import { FormSection } from "@/components/form/form-layout";
import { Alert } from "@/components/ui/alert";
import { useSession } from "@/features/auth/session";
import { CheckboxList, SwitchRow } from "@/features/settings/form-controls";
import { courierVerdict, reasonsText } from "./courier-model";
import type { CreateInput, CreateOutput } from "./product-form";

const RULES_ONLINE = "/settings/rules#rules-online";

/** CAT-23 (D-190): whether a courier may carry the product, from its flag, packaging and storage. */
export function CourierSection({
  control,
  canEdit,
  product,
}: {
  control: Control<CreateInput, unknown, CreateOutput>;
  canEdit: boolean;
  product: ProductDto | null;
}) {
  const { can } = useSession();
  const [courierSafe, courierHazards, storage] = useWatch({
    control,
    name: ["courierSafe", "courierHazards", "storageCondition"],
  });
  const verdict = courierVerdict({
    courierSafe,
    courierHazards,
    storageCondition: STORAGE_CONDITIONS.find((condition) => condition === storage) ?? null,
  });
  const branchBlocked = product?.courierBlockedBy ?? [];
  return (
    <FormSection
      title="Courier"
      description="Liquids, glass, chilled and frozen items stay out of courier parcels; the shop's own riders and pickup are not affected."
    >
      <Controller
        control={control}
        name="courierSafe"
        render={({ field }) => (
          <SwitchRow
            id="product-courierSafe"
            label="Courier-safe"
            description="Off: never sent by courier, whatever its packaging."
            checked={field.value}
            onCheckedChange={field.onChange}
            disabled={!canEdit}
          />
        )}
      />
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium" id="product-courierHazards-label">
          Packaging
        </span>
        <Controller
          control={control}
          name="courierHazards"
          render={({ field }) => (
            <CheckboxList
              id="product-courierHazards"
              legend="Packaging a courier may not carry"
              columns
              options={COURIER_HAZARDS.map((hazard) => ({
                value: hazard,
                label: COURIER_HAZARD_LABELS[hazard],
              }))}
              value={field.value}
              onChange={(next) =>
                field.onChange(COURIER_HAZARDS.filter((hazard) => next.includes(hazard)))
              }
              disabled={!canEdit}
            />
          )}
        />
        <span className="text-xs text-muted-foreground">
          Chilled and frozen come from Storage (Label and compliance).
        </span>
      </div>
      <Alert
        tone={verdict.blocked ? "warning" : "info"}
        title={verdict.blocked ? "Not for courier" : "Courier-safe"}
        className="md:col-span-2"
      >
        {verdict.text}{" "}
        {product && branchBlocked.length > 0 ? (
          <>At this branch now: {reasonsText(branchBlocked)}. </>
        ) : null}
        {verdict.blocked && can("settings.view") ? (
          <Link href={RULES_ONLINE} className="underline underline-offset-4">
            Courier rules
          </Link>
        ) : null}
      </Alert>
    </FormSection>
  );
}

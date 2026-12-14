"use client";

import {
  AD_PLACEMENT_LABELS,
  AD_PLACEMENTS,
  AD_PRICING_LABELS,
  businessDateOf,
  SPONSORED_SLOT_LABELS,
  SPONSORED_SLOTS,
  uuidv7,
  type AdBookingDto,
  type AdPlacement,
  type AdPricing,
  type CatalogSearchResultDto,
  type SupplierListItemDto,
} from "@supershop/shared";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { EntityPicker, CREATE_SUPPLIER } from "@/components/entity-picker";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { ImageUploadButton } from "@/components/image-upload";
import { MoneyInput } from "@/components/money-input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MultiPick } from "@/features/analytics/multi-pick";
import { useSession } from "@/features/auth/session";
import { move } from "@/lib/move";
import { searchSuppliers } from "@/features/procurement/api";
import { errorMessage, fieldErrorsOf, isStale } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { searchCatalog } from "@/features/suppliers/api";
import { useAdBookingMutation } from "./api";
import {
  AD_BOOKINGS,
  adBookingHref,
  bookingBody,
  draftPatch,
  emptyBooking,
  formOfBooking,
  isDisplayPlacement,
  newCreative,
  unitsText,
  unitsWithinBudget,
  unitWord,
  withBookingBranch,
  type BookingForm,
  type CreativeForm,
  type PickedRef,
  type Problems,
} from "./model";

/** ADS-01 (D-224): draft a supplier's ad, or change a draft. */

const MAX_CREATIVES = 20;
const MAX_PRODUCTS = 20;
const THUMB_PX = 64;

const PLACEMENT_OPTIONS = AD_PLACEMENTS.map((value) => ({
  value,
  label: AD_PLACEMENT_LABELS[value],
}));
const PRICING_CHOICES = (["flat", "per_thousand"] as const).map((value) => ({
  value,
  label: AD_PRICING_LABELS[value],
}));

function ProblemText({ text }: { text: string | undefined }) {
  return text ? (
    <p role="alert" className="text-xs font-medium text-destructive-strong">
      {text}
    </p>
  ) : null;
}

function CreativeRow({
  creative,
  index,
  count,
  problems,
  onChange,
  onMove,
  onRemove,
}: {
  creative: CreativeForm;
  index: number;
  count: number;
  problems: Problems;
  onChange: (creative: CreativeForm) => void;
  onMove: (delta: -1 | 1) => void;
  onRemove: () => void;
}) {
  const number = index + 1;
  return (
    <li className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-start">
      <span className="grid size-16 shrink-0 place-content-center overflow-hidden rounded-md border bg-muted/40">
        <Image
          src={creative.url}
          alt={creative.title || `Picture ${number}`}
          width={THUMB_PX}
          height={THUMB_PX}
          unoptimized
          className="size-full object-contain"
        />
      </span>
      <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-[1fr_8rem]">
        <Field
          id={`ab-creative-title-${index}`}
          label={`Picture ${number} title`}
          hint="Shown in the proof of play."
        >
          <Input
            id={`ab-creative-title-${index}`}
            value={creative.title}
            maxLength={120}
            onChange={(event) => onChange({ ...creative, title: event.target.value })}
          />
        </Field>
        <Field
          id={`ab-creative-seconds-${index}`}
          label="Seconds"
          error={problems[`creatives.${index}.durationSeconds`]}
        >
          <Input
            id={`ab-creative-seconds-${index}`}
            inputMode="numeric"
            value={creative.seconds}
            onChange={(event) => onChange({ ...creative, seconds: event.target.value })}
          />
        </Field>
      </div>
      <div className="flex gap-1 sm:flex-col">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Move picture ${number} up`}
          disabled={index === 0}
          onClick={() => onMove(-1)}
        >
          <ArrowUp aria-hidden />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Move picture ${number} down`}
          disabled={index === count - 1}
          onClick={() => onMove(1)}
        >
          <ArrowDown aria-hidden />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Remove picture ${number}`}
          onClick={onRemove}
        >
          <Trash2 aria-hidden />
        </Button>
      </div>
    </li>
  );
}

/** Products found by name, SKU or barcode, one entry per product. */
async function searchProducts(q: string): Promise<PickedRef[]> {
  const results = await searchCatalog(q);
  const seen = new Map<string, PickedRef>();
  results.forEach((result: CatalogSearchResultDto) => {
    if (!seen.has(result.productId))
      seen.set(result.productId, { id: result.productId, name: result.productName });
  });
  return [...seen.values()];
}

function Pictures({
  form,
  problems,
  set,
}: {
  form: BookingForm;
  problems: Problems;
  set: (change: Partial<BookingForm>) => void;
}) {
  return (
    <div className="flex flex-col gap-3 md:col-span-2">
      {form.creatives.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
          No pictures yet. Landscape pictures fill the customer displays and wide screens best.
        </p>
      ) : (
        <ul className="flex flex-col gap-3" aria-label="Pictures">
          {form.creatives.map((creative, index) => (
            <CreativeRow
              key={creative.id}
              creative={creative}
              index={index}
              count={form.creatives.length}
              problems={problems}
              onChange={(next) =>
                set({
                  creatives: form.creatives.map((entry) =>
                    entry.id === creative.id ? next : entry,
                  ),
                })
              }
              onMove={(delta) => set({ creatives: move(form.creatives, index, delta) })}
              onRemove={() =>
                set({ creatives: form.creatives.filter((entry) => entry.id !== creative.id) })
              }
            />
          ))}
        </ul>
      )}
      <ProblemText text={problems.creatives} />
      <div>
        <ImageUploadButton
          purpose="display_image"
          size="sm"
          disabled={form.creatives.length >= MAX_CREATIVES}
          onUploaded={(file) => set({ creatives: [...form.creatives, newCreative(file)] })}
        >
          Add a picture
        </ImageUploadButton>
      </div>
    </div>
  );
}

function SponsoredProducts({
  form,
  problems,
  set,
}: {
  form: BookingForm;
  problems: Problems;
  set: (change: Partial<BookingForm>) => void;
}) {
  return (
    <>
      <div className="flex flex-col gap-3 md:col-span-2">
        <Field id="ab-product" label="Add a product" hint="Only active products sold online.">
          <EntityPicker<PickedRef>
            id="ab-product"
            value={null}
            onChange={(product) => {
              if (product && !form.products.some((entry) => entry.id === product.id))
                set({ products: [...form.products, product] });
            }}
            search={searchProducts}
            getKey={(product) => product.id}
            renderOption={(product) => product.name}
            renderValue={(product) => product.name}
            placeholder="Search a product"
            queryKey={["ad-bookings", "product-search"]}
            disabled={form.products.length >= MAX_PRODUCTS}
          />
        </Field>
        {form.products.length === 0 ? (
          <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
            No products yet.
          </p>
        ) : (
          <ul className="flex flex-col divide-y rounded-lg border" aria-label="Sponsored products">
            {form.products.map((product, index) => (
              <li key={product.id} className="flex items-center justify-between gap-2 p-2 pl-3">
                <span className="min-w-0 text-sm">
                  {product.name}
                  <ProblemText text={problems[`productIds.${index}`]} />
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove ${product.name}`}
                  onClick={() =>
                    set({ products: form.products.filter((entry) => entry.id !== product.id) })
                  }
                >
                  <Trash2 aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )}
        <ProblemText text={problems.productIds} />
      </div>
      <div className="flex flex-col gap-2 md:col-span-2">
        <span id="ab-slots" className="text-sm font-medium">
          Shows on
        </span>
        <div className="flex flex-wrap gap-4" role="group" aria-labelledby="ab-slots">
          {SPONSORED_SLOTS.map((slot) => (
            <div key={slot} className="flex items-center gap-2">
              <Checkbox
                id={`ab-slot-${slot}`}
                checked={form.slots.includes(slot)}
                onCheckedChange={(checked) =>
                  set({
                    slots: SPONSORED_SLOTS.filter((entry) =>
                      entry === slot ? checked === true : form.slots.includes(entry),
                    ),
                  })
                }
              />
              <Label htmlFor={`ab-slot-${slot}`} className="font-normal">
                {SPONSORED_SLOT_LABELS[slot]}
              </Label>
            </div>
          ))}
        </div>
        <ProblemText text={problems.slots} />
        <p className="text-xs text-muted-foreground">
          Each is marked Sponsored. Search results show it when the search has one of the words
          below, or when the product matches the search; category pages show it in its category.
        </p>
      </div>
      <Field
        id="ab-keywords"
        label="Search words"
        hint="Separate with commas, e.g. rice, chal, miniket."
        error={problems.keywords}
        className="md:col-span-2"
      >
        <Input
          id="ab-keywords"
          value={form.keywords}
          onChange={(event) => set({ keywords: event.target.value })}
        />
      </Field>
    </>
  );
}

function saveError(error: unknown): string {
  return isStale(error)
    ? "Someone changed this booking meanwhile. Reload the page to see their changes."
    : errorMessage(error);
}

export function AdBookingForm({ booking }: { booking?: AdBookingDto }) {
  const router = useRouter();
  const { me, activeBranch } = useSession();
  const save = useAdBookingMutation();
  const [id] = useState(uuidv7);
  const [form, setForm] = useState<BookingForm>(() =>
    booking
      ? formOfBooking(booking)
      : emptyBooking(activeBranch?.id ?? "", businessDateOf(new Date())),
  );
  const [touched, setTouched] = useState(false);
  const [problems, setProblems] = useState<Problems>({});
  const [supplier, setSupplier] = useState<SupplierListItemDto | null>(null);
  const set = (change: Partial<BookingForm>) => {
    setForm((current) => ({ ...current, ...change }));
    setTouched(true);
  };
  const display = isDisplayPlacement(form.placement);
  const branchOptions = me.branches.map((branch) => ({ value: branch.id, label: branch.name }));
  const budgetUnits = unitsWithinBudget(form.pricing, form.amountPaisa, form.ratePaisa);
  const back = booking ? adBookingHref(booking.id) : AD_BOOKINGS;

  return (
    <FormLayout
      onSubmit={(event) => {
        event.preventDefault();
        const result = bookingBody(form, booking?.id ?? id);
        setProblems(result.ok ? {} : result.problems);
        if (!result.ok) return;
        save.mutate(
          booking
            ? {
                method: "patch",
                path: `/ad-bookings/${booking.id}`,
                body: draftPatch(result.body, booking),
              }
            : { method: "post", path: "/ad-bookings", body: result.body },
          {
            onSuccess: (saved) => {
              setTouched(false);
              toast.success(booking ? `${saved.number} saved` : `${saved.number} drafted`);
              router.push(adBookingHref(saved.id));
            },
            onError: (error) => setProblems(fieldErrorsOf(error)),
          },
        );
      }}
      dirty={touched && !save.isSuccess}
      pending={save.isPending}
      submitLabel={booking ? "Save the draft" : "Save as draft"}
      onCancel={() => router.push(back)}
      error={<FormError message={save.isError ? saveError(save.error) : null} />}
    >
      <FormSection
        title="Booking"
        description="A draft can change freely. Booking it puts it on the screens or in the shop between its dates."
      >
        <Field id="ab-supplier" label="Supplier" required error={problems.supplierId}>
          {booking ? (
            <p id="ab-supplier" className="text-sm">
              {booking.supplier.name}
            </p>
          ) : (
            <EntityPicker<SupplierListItemDto>
              create={CREATE_SUPPLIER}
              id="ab-supplier"
              value={supplier}
              onChange={(next) => {
                setSupplier(next);
                set({ supplier: next ? { id: next.id, name: next.name } : null });
              }}
              search={searchSuppliers}
              getKey={(entry) => entry.id}
              renderOption={(entry) => (
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{entry.name}</span>
                  <span className="font-mono text-xs text-muted-foreground">{entry.code}</span>
                </span>
              )}
              renderValue={(entry) => `${entry.code} · ${entry.name}`}
              placeholder="Search supplier"
              queryKey={["ad-bookings", "supplier-search"]}
              invalid={Boolean(problems.supplierId)}
            />
          )}
        </Field>
        <Field id="ab-name" label="Name" required error={problems.name}>
          <Input
            id="ab-name"
            value={form.name}
            maxLength={120}
            placeholder="e.g. Eid soap campaign"
            onChange={(event) => set({ name: event.target.value })}
          />
        </Field>
        <Field id="ab-placement" label="Placement" required>
          <SelectControl
            id="ab-placement"
            value={form.placement}
            onChange={(placement) => set({ placement: placement as AdPlacement })}
            options={PLACEMENT_OPTIONS}
            placeholder="Choose"
          />
        </Field>
        <Field
          id="ab-branch"
          label="Booked by"
          required
          hint="The branch that numbers the booking and bills the supplier."
          error={problems.branchId}
        >
          <SelectControl
            id="ab-branch"
            value={form.branchId}
            onChange={(branchId) => {
              setForm((current) => withBookingBranch(current, branchId));
              setTouched(true);
            }}
            options={branchOptions}
            placeholder="Choose the branch"
            invalid={Boolean(problems.branchId)}
          />
        </Field>
      </FormSection>

      <FormSection title="When and where">
        <Field id="ab-starts" label="From day" required error={problems.startsOn}>
          <Input
            id="ab-starts"
            type="date"
            value={form.startsOn}
            onChange={(event) => set({ startsOn: event.target.value })}
          />
        </Field>
        <Field id="ab-ends" label="Until day" required error={problems.endsOn}>
          <Input
            id="ab-ends"
            type="date"
            value={form.endsOn}
            onChange={(event) => set({ endsOn: event.target.value })}
          />
        </Field>
        <Field
          id="ab-runs-at"
          label="Runs at"
          hint="None ticked: every branch (only someone who sees every branch may book that)."
          error={problems.branchIds}
          className="md:col-span-2"
        >
          <MultiPick
            id="ab-runs-at"
            label="Runs at"
            noun={{ one: "branch", many: "branches" }}
            options={branchOptions}
            value={form.branchIds}
            onChange={(branchIds) => set({ branchIds, everyBranch: branchIds.length === 0 })}
          />
        </Field>
      </FormSection>

      <FormSection title="Price">
        <Field id="ab-pricing" label="Pricing" required>
          <SelectControl
            id="ab-pricing"
            value={form.pricing}
            onChange={(pricing) =>
              set({
                pricing: pricing as AdPricing,
                ...(pricing === "flat" ? { ratePaisa: null } : {}),
              })
            }
            options={PRICING_CHOICES}
            placeholder="Choose"
          />
        </Field>
        <Field
          id="ab-amount"
          label={form.pricing === "flat" ? "Fee for the period" : "Budget"}
          required
          hint={form.pricing === "flat" ? undefined : "The most the supplier is billed."}
          error={problems.amountPaisa}
        >
          <MoneyInput
            id="ab-amount"
            value={form.amountPaisa}
            onChange={(amountPaisa) => set({ amountPaisa })}
          />
        </Field>
        {form.pricing === "per_thousand" ? (
          <Field
            id="ab-rate"
            label={`Rate per 1,000 ${unitWord(form.placement)}`}
            required
            hint={
              budgetUnits === null
                ? undefined
                : `The budget pays for ${unitsText(budgetUnits, form.placement)}.`
            }
            error={problems.ratePerThousandPaisa}
          >
            <MoneyInput
              id="ab-rate"
              value={form.ratePaisa}
              onChange={(ratePaisa) => set({ ratePaisa })}
            />
          </Field>
        ) : null}
        <Field
          id="ab-guaranteed"
          label={`${display ? "Plays" : "Views"} promised`}
          hint="Empty: none promised."
          error={problems.guaranteedUnits}
        >
          <Input
            id="ab-guaranteed"
            inputMode="numeric"
            value={form.guaranteedUnits}
            onChange={(event) => set({ guaranteedUnits: event.target.value })}
          />
        </Field>
        <Field
          id="ab-priority"
          label="Priority"
          hint="0–100. When two ads could show, the higher wins."
          error={problems.priority}
        >
          <Input
            id="ab-priority"
            inputMode="numeric"
            value={form.priority}
            onChange={(event) => set({ priority: event.target.value })}
          />
        </Field>
      </FormSection>

      <FormSection
        title={display ? "Pictures" : "Products"}
        description={
          display
            ? "Shown in this order, each for its seconds, all day on the booking's days."
            : "Shown in the shop and app, each marked Sponsored, when in stock at the branch."
        }
      >
        {display ? (
          <Pictures form={form} problems={problems} set={set} />
        ) : (
          <SponsoredProducts form={form} problems={problems} set={set} />
        )}
      </FormSection>

      <FormSection title="Note">
        <Field id="ab-note" label="Note" error={problems.note} className="md:col-span-2">
          <Textarea
            id="ab-note"
            rows={3}
            value={form.note}
            onChange={(event) => set({ note: event.target.value })}
          />
        </Field>
      </FormSection>
    </FormLayout>
  );
}

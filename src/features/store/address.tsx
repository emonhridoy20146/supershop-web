"use client";

import {
  BD_DISTRICTS,
  BD_DIVISION_NAMES,
  districtsOf,
  divisionOfDistrict,
  formatBdAddress,
  type BdDivision,
  type GeoPoint,
  type MapPlaceDto,
} from "@supershop/shared";
import { Field } from "@/components/form/field";
import { Input } from "@/components/ui/input";
import { SelectControl } from "@/features/settings/form-controls";

/**
 * ONL-35: a Bangladeshi delivery address as typed — division → district → upazila/thana →
 * union/area → postcode, with the house or road and a landmark. Empty strings are "not given".
 */
export interface AddressInput {
  readonly line: string;
  readonly area: string;
  readonly upazila: string;
  readonly district: string;
  readonly division: string;
  readonly postcode: string;
  readonly landmark: string;
  /** INT-11 (D-171): the pin from the map search or "use my location"; distance and zones use it. */
  readonly location?: GeoPoint | null;
}

export const EMPTY_ADDRESS: AddressInput = {
  line: "",
  area: "",
  upazila: "",
  district: "",
  division: "",
  postcode: "",
  landmark: "",
};

/** The API's address (`storeAddressSchema`): trimmed, with blank optional parts left out. */
export function addressBody(input: AddressInput) {
  const optional = (key: "upazila" | "district" | "division" | "postcode" | "landmark") => {
    const value = input[key].trim();
    return value ? { [key]: value } : {};
  };
  return {
    line: input.line.trim(),
    area: input.area.trim(),
    ...optional("upazila"),
    ...optional("district"),
    ...optional("division"),
    ...optional("postcode"),
    ...optional("landmark"),
    ...(input.location ? { location: input.location } : {}),
  };
}

const isDistrict = (name: string | null): name is string =>
  name !== null && (BD_DISTRICTS as readonly string[]).includes(name);

/**
 * INT-11: the address parts a place found on the map fills in, keeping what was typed where the
 * map knows nothing. The house and road stays the shopper's own unless it is still empty.
 */
export function placeToAddress(input: AddressInput, place: MapPlaceDto): AddressInput {
  const district = isDistrict(place.district) ? place.district : input.district;
  return {
    ...input,
    line: input.line.trim() ? input.line : place.text,
    area: place.area ?? input.area,
    upazila: place.upazila ?? input.upazila,
    district,
    division: divisionOfDistrict(district) ?? input.division,
    postcode: place.postcode ?? input.postcode,
    location: place.location,
  };
}

/** What is wrong with the address, by field; empty when it can be sent. */
export function addressProblems(
  input: AddressInput,
  options: { readonly needDistrict?: boolean } = {},
): Partial<Record<keyof AddressInput, string>> {
  const problems: Partial<Record<keyof AddressInput, string>> = {};
  // ONL-18: the courier's fee and deadline depend on the district.
  if (options.needDistrict && !input.district) problems.district = "Choose the district";
  if (!input.line.trim()) problems.line = "Enter the house and road";
  if (!input.area.trim()) problems.area = "Enter the area";
  const postcode = input.postcode.trim();
  if (postcode && !/^\d{4}$/.test(postcode)) problems.postcode = "A postcode has 4 digits";
  if (input.district && input.division && divisionOfDistrict(input.district) !== input.division)
    problems.district = "This district is not in that division";
  return problems;
}

/** Choosing a district fills its division; choosing a division drops a district not in it. */
export function withDistrict(input: AddressInput, district: string): AddressInput {
  return { ...input, district, division: divisionOfDistrict(district) ?? input.division };
}

export function withDivision(input: AddressInput, division: string): AddressInput {
  const keep = input.district && divisionOfDistrict(input.district) === division;
  return { ...input, division, district: keep ? input.district : "" };
}

/** One line for the order pages and the rider (ONL-35), from a stored address. */
export function addressLine(address: Readonly<Record<string, unknown>> | null): string | null {
  if (!address) return null;
  const text = (key: string) => {
    const value = typeof address[key] === "string" ? String(address[key]).trim() : "";
    return value || undefined;
  };
  const line = formatBdAddress({
    line: text("line") ?? "",
    area: text("area") ?? "",
    upazila: text("upazila"),
    district: text("district"),
    postcode: text("postcode"),
    landmark: text("landmark"),
  });
  return line || null;
}

/** The address fields for checkout and phone orders; `prefix` keeps the ids unique. */
export function AddressFields({
  prefix,
  value,
  onChange,
  problem,
  areas = [],
}: {
  prefix: string;
  value: AddressInput;
  onChange: (next: AddressInput) => void;
  /** The message to show under a field, when it should show. */
  problem: (key: keyof AddressInput) => string | undefined;
  /** Areas the shop delivers to, offered as suggestions. */
  areas?: readonly string[];
}) {
  const id = (key: string) => `${prefix}-${key}`;
  const districts = value.division
    ? districtsOf(value.division as BdDivision)
    : (BD_DISTRICTS as readonly string[]);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field
        id={id("line")}
        label="House and road"
        hint="House, road, block or village"
        className="sm:col-span-2"
        error={problem("line")}
        required
      >
        <Input
          id={id("line")}
          autoComplete="address-line1"
          value={value.line}
          onChange={(event) => onChange({ ...value, line: event.target.value })}
        />
      </Field>
      <Field
        id={id("area")}
        label="Area or union"
        hint={areas.length > 0 ? `We deliver to ${areas.slice(0, 6).join(", ")}…` : undefined}
        error={problem("area")}
        required
      >
        <Input
          id={id("area")}
          list={id("areas")}
          autoComplete="address-level3"
          value={value.area}
          onChange={(event) => onChange({ ...value, area: event.target.value })}
        />
      </Field>
      <datalist id={id("areas")}>
        {areas.map((area) => (
          <option key={area} value={area} />
        ))}
      </datalist>
      <Field id={id("upazila")} label="Upazila or thana" error={problem("upazila")}>
        <Input
          id={id("upazila")}
          autoComplete="address-level2"
          value={value.upazila}
          onChange={(event) => onChange({ ...value, upazila: event.target.value })}
        />
      </Field>
      <Field id={id("district")} label="District" error={problem("district")}>
        <SelectControl
          id={id("district")}
          value={value.district}
          onChange={(district) => onChange(withDistrict(value, district))}
          placeholder="Choose the district"
          noneLabel="Not given"
          invalid={Boolean(problem("district"))}
          options={districts.map((district) => ({ value: district, label: district }))}
        />
      </Field>
      <Field id={id("division")} label="Division" error={problem("division")}>
        <SelectControl
          id={id("division")}
          value={value.division}
          onChange={(division) => onChange(withDivision(value, division))}
          placeholder="Choose the division"
          noneLabel="Not given"
          options={BD_DIVISION_NAMES.map((division) => ({ value: division, label: division }))}
        />
      </Field>
      <Field id={id("postcode")} label="Postcode (optional)" error={problem("postcode")}>
        <Input
          id={id("postcode")}
          inputMode="numeric"
          maxLength={4}
          autoComplete="postal-code"
          value={value.postcode}
          onChange={(event) => onChange({ ...value, postcode: event.target.value })}
        />
      </Field>
      <Field id={id("landmark")} label="Landmark (optional)" className="sm:col-span-2">
        <Input
          id={id("landmark")}
          value={value.landmark}
          onChange={(event) => onChange({ ...value, landmark: event.target.value })}
        />
      </Field>
    </div>
  );
}

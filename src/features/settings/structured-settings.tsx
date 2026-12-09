"use client";

import {
  type Role,
  SYSTEM_ROLE_DEFINITIONS,
  CREDIT_ACCOUNT_TYPE_LABELS,
  CREDIT_ACCOUNT_TYPES,
  type CreditAccountType,
  PAYMENT_ACCOUNT_METHODS,
  PAYMENT_METHOD_LABELS,
  COUNTER_PAYMENT_METHODS,
  type PaymentAccount,
  type PaymentAccountMethod,
  type FileDto,
  type PaymentMethod,
  FARM_GRADES,
  formatPercentBp,
  parsePercentBp,
  type FarmGradeFactors,
  paisa,
  type Paisa,
  type DockConfig,
  type MatchTolerance,
  type RailLimits,
  type ColdMonitoringConfig,
  type DispatchCheckConfig,
  type ProductionPlanningConfig,
  BD_DISTRICTS,
  COURIER_PROVIDER_LABELS,
  COURIER_ALLOWABLE_REASONS,
  COURIER_BLOCK_REASON_LABELS,
  type CourierAllowableReason,
  COURIER_PROVIDERS,
  PAYMENT_GATEWAY_LABELS,
  PAYMENT_GATEWAYS,
  type CourierProvider,
  type BanglaQrMerchant,
  type RepaymentBankAccount,
  type PaymentGateway,
  type SendWindow,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, ImageIcon, MapPin, Plus, Trash2 } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import { ImageUploadButton } from "@/components/image-upload";
import { MoneyInput } from "@/components/money-input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { parseTemperature, temperatureText } from "@/features/cold-chain/model";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { channelRows, moveChannel, toggleChannel } from "./channel-order";
import { CONFIG_FIELDS, configTexts, configValue, type ConfigKind } from "./config-fields";

/** A signed number needs the minus key, which the numeric pads lack. */
const CONFIG_INPUT_MODES = {
  int: "numeric",
  signedInt: "text",
  percent: "decimal",
  switch: "none",
} as const;
import { SelectControl } from "./form-controls";
import {
  BANK_ACCOUNT_FIELD_LABELS,
  type Geofence,
  geofenceOf,
  type QrImage,
  UNTIL_MIDNIGHT,
} from "./structured-settings-model";

export {
  BANK_ACCOUNT_FIELD_LABELS,
  type Geofence,
  geofenceOf,
  type QrImage,
  roleNames,
  sendWindowText,
  UNTIL_MIDNIGHT,
} from "./structured-settings-model";

/** ORG-07: which payment methods the counters take; cash always. */
/** CRD-23: the credit account types given a monthly consolidated invoice; none is allowed. */
export function AccountTypesEditor({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: readonly CreditAccountType[];
  onChange: (value: CreditAccountType[]) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset id={id} className="grid grid-cols-1 gap-1 sm:grid-cols-2">
      <legend className="sr-only">Account types given a monthly invoice</legend>
      {CREDIT_ACCOUNT_TYPES.map((type) => (
        <label
          key={type}
          className="flex min-h-11 items-center gap-2 rounded-md px-2 text-sm hover:bg-accent/50"
        >
          <Checkbox
            checked={value.includes(type)}
            disabled={disabled}
            onCheckedChange={(next) =>
              onChange(
                next === true
                  ? CREDIT_ACCOUNT_TYPES.filter((entry) => entry === type || value.includes(entry))
                  : value.filter((entry) => entry !== type),
              )
            }
          />
          {CREDIT_ACCOUNT_TYPE_LABELS[type]}
        </label>
      ))}
    </fieldset>
  );
}

/** AUTH-03: the staff roles that can sign in (supplier, customer and investor roles cannot). */
const STAFF_ROLE_DEFINITIONS = SYSTEM_ROLE_DEFINITIONS.filter((role) => role.audience === "staff");

/** AUTH-03 (D-228): the staff roles that confirm a sign-in with a code by SMS; none is allowed. */
export function StaffRolesEditor({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: readonly Role[];
  onChange: (value: Role[]) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset id={id} className="grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-3">
      <legend className="sr-only">Roles that confirm sign-in with an SMS code</legend>
      {STAFF_ROLE_DEFINITIONS.map((role) => (
        <label
          key={role.key}
          className="flex min-h-11 items-center gap-2 rounded-md px-2 text-sm hover:bg-accent/50"
        >
          <Checkbox
            checked={value.includes(role.key)}
            disabled={disabled}
            onCheckedChange={(next) =>
              onChange(
                next === true
                  ? STAFF_ROLE_DEFINITIONS.filter(
                      (entry) => entry.key === role.key || value.includes(entry.key),
                    ).map((entry) => entry.key)
                  : value.filter((entry) => entry !== role.key),
              )
            }
          />
          {role.name}
        </label>
      ))}
    </fieldset>
  );
}

export function MethodsEditor({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: readonly PaymentMethod[];
  onChange: (value: PaymentMethod[]) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset id={id} className="grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-3">
      <legend className="sr-only">Payment methods taken</legend>
      {COUNTER_PAYMENT_METHODS.map((method) => {
        const checked = value.includes(method);
        return (
          <label
            key={method}
            className="flex min-h-11 items-center gap-2 rounded-md px-2 text-sm hover:bg-accent/50"
          >
            <Checkbox
              checked={checked}
              disabled={disabled || method === "cash"}
              onCheckedChange={(next) =>
                onChange(
                  next === true
                    ? COUNTER_PAYMENT_METHODS.filter(
                        (entry) => entry === method || value.includes(entry),
                      )
                    : value.filter((entry) => entry !== method),
                )
              }
            />
            {PAYMENT_METHOD_LABELS[method]}
            {method === "cash" ? (
              <span className="text-xs text-muted-foreground">(always)</span>
            ) : null}
          </label>
        );
      })}
    </fieldset>
  );
}

/** POS-33 (D-195): the e-receipt channels, tried in this order until one sends. */
export function ChannelsEditor<C extends string>({
  id,
  value,
  onChange,
  disabled,
  all,
  labels,
  legend,
}: {
  id: string;
  value: readonly C[];
  onChange: (value: C[]) => void;
  disabled?: boolean;
  /** Every channel, and how each reads. */
  all: readonly C[];
  labels: Readonly<Record<C, string>>;
  legend: string;
}) {
  return (
    <fieldset id={id} className="flex w-full flex-col gap-1">
      <legend className="sr-only">{legend}</legend>
      {channelRows(value, all).map((row, index) => (
        <div
          key={row.channel}
          className="flex min-h-11 items-center justify-between gap-2 rounded-md px-2 text-sm hover:bg-accent/50"
        >
          <label className="flex items-center gap-2">
            <Checkbox
              checked={row.used}
              disabled={disabled || (row.used && value.length === 1)}
              onCheckedChange={(next) => onChange(toggleChannel(value, row.channel, next === true))}
            />
            {row.used ? `${index + 1}. ` : ""}
            {labels[row.channel]}
          </label>
          {row.used ? (
            <span className="flex gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Try ${labels[row.channel]} earlier`}
                disabled={disabled || index === 0}
                onClick={() => onChange(moveChannel(value, row.channel, -1))}
              >
                <ArrowUp aria-hidden />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Try ${labels[row.channel]} later`}
                disabled={disabled || index === value.length - 1}
                onClick={() => onChange(moveChannel(value, row.channel, 1))}
              >
                <ArrowDown aria-hidden />
              </Button>
            </span>
          ) : null}
        </div>
      ))}
    </fieldset>
  );
}

/** CAT-23 (D-190): the kinds of item a branch's couriers may carry; marked items never go. */
export function CourierAllowedEditor({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: readonly CourierAllowableReason[];
  onChange: (value: CourierAllowableReason[]) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset id={id} className="grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-4">
      <legend className="sr-only">Items a courier may carry</legend>
      {COURIER_ALLOWABLE_REASONS.map((reason) => (
        <label
          key={reason}
          className="flex min-h-11 items-center gap-2 rounded-md px-2 text-sm hover:bg-accent/50"
        >
          <Checkbox
            checked={value.includes(reason)}
            disabled={disabled}
            onCheckedChange={(next) =>
              onChange(
                next === true
                  ? COURIER_ALLOWABLE_REASONS.filter(
                      (entry) => entry === reason || value.includes(entry),
                    )
                  : value.filter((entry) => entry !== reason),
              )
            }
          />
          {COURIER_BLOCK_REASON_LABELS[reason]}
        </label>
      ))}
    </fieldset>
  );
}

/** ORG-07: merchant wallet numbers, bank accounts and card terminals shown to customers. */
export function AccountsEditor({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: readonly PaymentAccount[];
  onChange: (value: PaymentAccount[]) => void;
  disabled?: boolean;
}) {
  const update = (index: number, patch: Partial<PaymentAccount>) =>
    onChange(value.map((entry, at) => (at === index ? { ...entry, ...patch } : entry)));
  return (
    <div id={id} className="flex flex-col gap-2">
      {value.length === 0 ? (
        <p className="text-sm text-muted-foreground">No merchant numbers or accounts yet.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {value.map((account, index) => (
            <li
              key={index}
              className="grid grid-cols-1 gap-2 rounded-md border p-2 sm:grid-cols-[10rem_minmax(0,1fr)_minmax(0,1fr)_auto]"
            >
              <SelectControl
                id={`${id}-method-${index}`}
                ariaLabel="Method"
                value={account.method}
                onChange={(method) => update(index, { method: method as PaymentAccountMethod })}
                placeholder="Method"
                options={PAYMENT_ACCOUNT_METHODS.map((method) => ({
                  value: method,
                  label: PAYMENT_METHOD_LABELS[method],
                }))}
                disabled={disabled}
              />
              <Input
                aria-label="Label"
                placeholder="e.g. bKash merchant"
                value={account.label}
                maxLength={60}
                onChange={(event) => update(index, { label: event.target.value })}
                disabled={disabled}
              />
              <Input
                aria-label="Number"
                placeholder="01XXXXXXXXX or account no."
                value={account.number}
                maxLength={40}
                onChange={(event) => update(index, { number: event.target.value })}
                className="font-mono"
                disabled={disabled}
              />
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Remove ${account.label || "account"}`}
                onClick={() => onChange(value.filter((_, at) => at !== index))}
                disabled={disabled}
              >
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div>
        <Button
          variant="outline"
          size="sm"
          disabled={disabled || value.length >= 20}
          onClick={() => onChange([...value, { method: "bkash", label: "", number: "" }])}
        >
          <Plus aria-hidden />
          Add a number or account
        </Button>
      </div>
    </div>
  );
}

/** A stored picture by id, shown small (its URL comes from the file record). */
function FileThumb({
  fileId,
  alt,
  className,
}: {
  fileId: string;
  alt: string;
  className?: string;
}) {
  const file = useQuery({
    queryKey: ["files", fileId],
    queryFn: () => api.get<FileDto>(`/files/${fileId}`),
    staleTime: 5 * 60_000,
  });
  return (
    <span
      className={cn(
        "grid size-20 shrink-0 place-content-center overflow-hidden rounded-md border bg-muted/40",
        className,
      )}
    >
      {file.data ? (
        <Image
          src={file.data.url}
          alt={alt}
          width={80}
          height={80}
          unoptimized
          className="size-full object-contain"
        />
      ) : (
        <ImageIcon className="size-5 text-muted-foreground" aria-hidden />
      )}
    </span>
  );
}

/** CFD-02: one picture (the display logo); empty = none. */
export function ImageEditor({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <div id={id} className="flex flex-wrap items-center gap-3">
      {value ? <FileThumb fileId={value} alt="Customer display logo" /> : null}
      <ImageUploadButton
        purpose="display_image"
        onUploaded={(file) => onChange(file.id)}
        disabled={disabled}
      >
        {value ? "Replace" : "Upload picture"}
      </ImageUploadButton>
      {value ? (
        <Button variant="ghost" onClick={() => onChange("")} disabled={disabled}>
          <Trash2 aria-hidden />
          Remove
        </Button>
      ) : null}
    </div>
  );
}

/** CFD-02: the pictures the idle customer display rotates through, in order. */
export function ImagesEditor({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: readonly string[];
  onChange: (value: string[]) => void;
  disabled?: boolean;
}) {
  return (
    <div id={id} className="flex flex-col gap-2">
      {value.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No pictures yet; the display shows the logo.
        </p>
      ) : (
        <ul className="flex flex-wrap gap-3">
          {value.map((fileId, index) => (
            <li key={fileId} className="flex flex-col items-center gap-1">
              <FileThumb fileId={fileId} alt={`Display picture ${index + 1}`} className="size-24" />
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Remove picture ${index + 1}`}
                onClick={() => onChange(value.filter((entry) => entry !== fileId))}
                disabled={disabled}
              >
                <Trash2 aria-hidden />
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div>
        <ImageUploadButton
          purpose="display_image"
          onUploaded={(file) => onChange([...value, file.id])}
          disabled={disabled || value.length >= 12}
          size="sm"
        >
          Add a picture
        </ImageUploadButton>
      </div>
    </div>
  );
}

/** CFD-04: the merchant QR picture shown on the customer display for each method. */
export function QrImagesEditor({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: readonly QrImage[];
  onChange: (value: QrImage[]) => void;
  disabled?: boolean;
}) {
  const free = PAYMENT_ACCOUNT_METHODS.filter(
    (method) => !value.some((entry) => entry.method === method),
  );
  return (
    <div id={id} className="flex flex-col gap-2">
      {value.length === 0 ? (
        <p className="text-sm text-muted-foreground">No QR codes yet.</p>
      ) : (
        <ul className="flex flex-wrap gap-4">
          {value.map((entry) => (
            <li key={entry.method} className="flex items-center gap-3 rounded-md border p-2">
              <FileThumb
                fileId={entry.fileId}
                alt={`${PAYMENT_METHOD_LABELS[entry.method]} QR code`}
              />
              <span className="flex flex-col gap-1">
                <span className="text-sm font-medium">{PAYMENT_METHOD_LABELS[entry.method]}</span>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Remove the ${PAYMENT_METHOD_LABELS[entry.method]} QR code`}
                  onClick={() => onChange(value.filter((row) => row.method !== entry.method))}
                  disabled={disabled}
                >
                  <Trash2 aria-hidden />
                  Remove
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {free.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          {free.map((method) => (
            <ImageUploadButton
              key={method}
              purpose="payment_qr"
              size="sm"
              disabled={disabled}
              onUploaded={(file) => onChange([...value, { method, fileId: file.id }])}
            >
              {PAYMENT_METHOD_LABELS[method]} QR
            </ImageUploadButton>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function GeofenceEditor({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: Geofence | null;
  onChange: (value: Geofence | null) => void;
  disabled?: boolean;
}) {
  const [lat, setLat] = useState(value ? String(value.lat) : "");
  const [lng, setLng] = useState(value ? String(value.lng) : "");
  const [radius, setRadius] = useState(value ? String(value.radiusMeters) : "");
  const [locating, setLocating] = useState<string | null>(null);
  const update = (next: { lat?: string; lng?: string; radius?: string }) => {
    const values = { lat, lng, radius, ...next };
    setLat(values.lat);
    setLng(values.lng);
    setRadius(values.radius);
    onChange(geofenceOf(values.lat, values.lng, values.radius));
  };
  const here = () => {
    if (!("geolocation" in navigator)) return setLocating("This device cannot share its location.");
    setLocating("Finding this device…");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(null);
        update({
          lat: position.coords.latitude.toFixed(6),
          lng: position.coords.longitude.toFixed(6),
          radius: radius || "100",
        });
      },
      () => setLocating("The location was not shared."),
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  };
  return (
    <div id={id} className="flex w-full flex-col gap-2">
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="flex flex-col gap-1 text-sm">
          Latitude
          <Input
            inputMode="decimal"
            value={lat}
            placeholder="e.g. 24.374"
            disabled={disabled}
            onChange={(event) => update({ lat: event.target.value })}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Longitude
          <Input
            inputMode="decimal"
            value={lng}
            placeholder="e.g. 88.601"
            disabled={disabled}
            onChange={(event) => update({ lng: event.target.value })}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Radius (metres)
          <Input
            inputMode="numeric"
            value={radius}
            placeholder="e.g. 100"
            disabled={disabled}
            onChange={(event) => update({ radius: event.target.value })}
          />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={here} disabled={disabled}>
          <MapPin aria-hidden />
          Use this device&apos;s location
        </Button>
        {lat || lng || radius ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => update({ lat: "", lng: "", radius: "" })}
            disabled={disabled}
          >
            <Trash2 aria-hidden />
            Clear
          </Button>
        ) : null}
        {locating ? (
          <span className="text-xs text-muted-foreground" role="status">
            {locating}
          </span>
        ) : null}
      </div>
    </div>
  );
}

/** The typed percentages as grade factors; a value that is not a percentage stays NaN for the schema to refuse. */
export function gradeFactorsOf(
  texts: Readonly<Record<keyof FarmGradeFactors, string>>,
): FarmGradeFactors {
  const factor = (text: string) => {
    try {
      return parsePercentBp(text);
    } catch {
      return Number.NaN;
    }
  };
  return { A: factor(texts.A), B: factor(texts.B), C: factor(texts.C) };
}

/** PUR-13: what each farm-produce grade pays, as a percentage of the day's benchmark price. */
export function GradeFactorsEditor({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: FarmGradeFactors;
  onChange: (value: FarmGradeFactors) => void;
  disabled?: boolean;
}) {
  const [texts, setTexts] = useState<Record<keyof FarmGradeFactors, string>>(() => ({
    A: formatPercentBp(value.A),
    B: formatPercentBp(value.B),
    C: formatPercentBp(value.C),
  }));
  return (
    <div id={id} className="grid w-full gap-2 sm:grid-cols-3">
      {FARM_GRADES.map((grade) => (
        <label key={grade} className="flex flex-col gap-1 text-sm">
          Grade {grade} (% of benchmark)
          <Input
            inputMode="decimal"
            value={texts[grade]}
            disabled={disabled}
            onChange={(event) => {
              const next = { ...texts, [grade]: event.target.value };
              setTexts(next);
              onChange(gradeFactorsOf(next));
            }}
          />
        </label>
      ))}
    </div>
  );
}

const RAIL_FIELDS: readonly { key: keyof RailLimits; label: string }[] = [
  { key: "rtgsMinPaisa", label: "RTGS from" },
  { key: "npsbMaxPaisa", label: "NPSB up to" },
  { key: "beftnMaxPaisa", label: "BEFTN up to" },
];

/** PAY-08: the amounts that decide a bank transfer's rail. An empty amount stays NaN for the schema to refuse. */
export function RailLimitsEditor({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: RailLimits;
  onChange: (value: RailLimits) => void;
  disabled?: boolean;
}) {
  const [amounts, setAmounts] = useState<Record<keyof RailLimits, Paisa | null>>(() => ({
    rtgsMinPaisa: paisa(value.rtgsMinPaisa),
    npsbMaxPaisa: paisa(value.npsbMaxPaisa),
    beftnMaxPaisa: paisa(value.beftnMaxPaisa),
  }));
  return (
    <div id={id} className="grid w-full gap-2 sm:grid-cols-3">
      {RAIL_FIELDS.map((field) => (
        <label key={field.key} className="flex flex-col gap-1 text-sm">
          {field.label}
          <MoneyInput
            value={amounts[field.key]}
            disabled={disabled}
            onChange={(amount) => {
              const next = { ...amounts, [field.key]: amount };
              setAmounts(next);
              onChange({
                rtgsMinPaisa: next.rtgsMinPaisa ?? Number.NaN,
                npsbMaxPaisa: next.npsbMaxPaisa ?? Number.NaN,
                beftnMaxPaisa: next.beftnMaxPaisa ?? Number.NaN,
              });
            }}
          />
        </label>
      ))}
    </div>
  );
}

/** SUP-08: how far a receipt cost may exceed the order and an invoice may differ, and still match. */
export function MatchToleranceEditor({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: MatchTolerance;
  onChange: (value: MatchTolerance) => void;
  disabled?: boolean;
}) {
  const [percent, setPercent] = useState(formatPercentBp(value.costBp));
  const [amount, setAmount] = useState<Paisa | null>(paisa(value.amountPaisa));
  const costBp = (text: string) => {
    try {
      return parsePercentBp(text);
    } catch {
      return Number.NaN;
    }
  };
  return (
    <div id={id} className="grid w-full gap-2 sm:grid-cols-2">
      <label className="flex flex-col gap-1 text-sm">
        Cost above the order (%)
        <Input
          inputMode="decimal"
          value={percent}
          disabled={disabled}
          onChange={(event) => {
            setPercent(event.target.value);
            onChange({ costBp: costBp(event.target.value), amountPaisa: amount ?? Number.NaN });
          }}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Invoice differing from the receipt by
        <MoneyInput
          value={amount}
          disabled={disabled}
          onChange={(next) => {
            setAmount(next);
            onChange({ costBp: costBp(percent), amountPaisa: next ?? Number.NaN });
          }}
        />
      </label>
    </div>
  );
}

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

/** SUP-16: a branch's receiving dock — on or off, bays, slot length, hours, closed days. */
export function DockConfigEditor({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: DockConfig;
  onChange: (value: DockConfig) => void;
  disabled?: boolean;
}) {
  const [text, setText] = useState({
    docks: String(value.docks),
    slotMinutes: String(value.slotMinutes),
    bookAheadDays: String(value.bookAheadDays),
  });
  const whole = (input: string) => (/^\d+$/.test(input.trim()) ? Number(input) : Number.NaN);
  const emit = (next: Partial<DockConfig>, nextText = text) =>
    onChange({
      ...value,
      docks: whole(nextText.docks),
      slotMinutes: whole(nextText.slotMinutes),
      bookAheadDays: whole(nextText.bookAheadDays),
      ...next,
    });
  const number = (key: keyof typeof text, label: string) => (
    <label className="flex flex-col gap-1 text-sm">
      {label}
      <Input
        inputMode="numeric"
        value={text[key]}
        disabled={disabled}
        onChange={(event) => {
          const nextText = { ...text, [key]: event.target.value };
          setText(nextText);
          emit({}, nextText);
        }}
      />
    </label>
  );
  return (
    <div id={id} className="flex w-full flex-col gap-3">
      <label className="flex items-center gap-2 text-sm">
        <Switch
          checked={value.enabled}
          disabled={disabled}
          onCheckedChange={(enabled) => emit({ enabled })}
        />
        Suppliers book delivery slots
      </label>
      <div className="grid gap-2 sm:grid-cols-3">
        {number("docks", "Unloading bays")}
        {number("slotMinutes", "Slot length (minutes)")}
        {number("bookAheadDays", "Book up to (days ahead)")}
        <label className="flex flex-col gap-1 text-sm">
          Opens at
          <Input
            type="time"
            value={value.opensAt}
            disabled={disabled}
            onChange={(event) => emit({ opensAt: event.target.value })}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Closes at
          <Input
            type="time"
            value={value.closesAt}
            disabled={disabled}
            onChange={(event) => emit({ closesAt: event.target.value })}
          />
        </label>
      </div>
      <fieldset className="flex flex-col gap-1 text-sm">
        <legend className="mb-1">Closed on</legend>
        <div className="flex flex-wrap gap-3">
          {DAY_NAMES.map((day, index) => (
            <label key={day} className="flex items-center gap-1.5">
              <Checkbox
                checked={value.closedWeekdays.includes(index)}
                disabled={disabled}
                onCheckedChange={(checked) =>
                  emit({
                    closedWeekdays:
                      checked === true
                        ? [...value.closedWeekdays, index].sort((a, b) => a - b)
                        : value.closedWeekdays.filter((entry) => entry !== index),
                  })
                }
              />
              {day}
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}

/** Degrees typed in a field as tenths, or NaN so the shared schema refuses it. */
const deciOf = (text: string) => {
  const parsed = parseTemperature(text);
  return "deci" in parsed ? parsed.deci : Number.NaN;
};

/** CLD-02: when a deviation is critical, when it escalates, and the grace before a missed log. */
export function ColdMonitoringEditor({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: ColdMonitoringConfig;
  onChange: (value: ColdMonitoringConfig) => void;
  disabled?: boolean;
}) {
  const [text, setText] = useState({
    criticalMarginDeci: temperatureText(value.criticalMarginDeci),
    escalateAfterMinutes: String(value.escalateAfterMinutes),
    missedLogGraceMinutes: String(value.missedLogGraceMinutes),
  });
  const whole = (input: string) => (/^\d+$/.test(input.trim()) ? Number(input) : Number.NaN);
  const field = (key: keyof typeof text, label: string, decimal = false) => (
    <label className="flex flex-col gap-1 text-sm">
      {label}
      <Input
        inputMode={decimal ? "decimal" : "numeric"}
        value={text[key]}
        disabled={disabled}
        onChange={(event) => {
          const next = { ...text, [key]: event.target.value };
          setText(next);
          onChange({
            criticalMarginDeci: deciOf(next.criticalMarginDeci),
            escalateAfterMinutes: whole(next.escalateAfterMinutes),
            missedLogGraceMinutes: whole(next.missedLogGraceMinutes),
          });
        }}
      />
    </label>
  );
  return (
    <div id={id} className="grid w-full gap-2 sm:grid-cols-3">
      {field("criticalMarginDeci", "Critical when out by (°C)", true)}
      {field("escalateAfterMinutes", "Escalate if not acknowledged in (minutes)")}
      {field("missedLogGraceMinutes", "Grace before a log is missed (minutes)")}
    </div>
  );
}

/** CLD-03: whether cold orders need a cool-box check before leaving, how recent, and the ranges. */
export function ColdDispatchCheckEditor({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: DispatchCheckConfig;
  onChange: (value: DispatchCheckConfig) => void;
  disabled?: boolean;
}) {
  const [text, setText] = useState({
    maxAgeMinutes: String(value.maxAgeMinutes),
    chilledMinDeci: temperatureText(value.chilledMinDeci),
    chilledMaxDeci: temperatureText(value.chilledMaxDeci),
    frozenMaxDeci: temperatureText(value.frozenMaxDeci),
  });
  const emit = (next: Partial<DispatchCheckConfig>, nextText = text) =>
    onChange({
      ...value,
      maxAgeMinutes: /^\d+$/.test(nextText.maxAgeMinutes.trim())
        ? Number(nextText.maxAgeMinutes)
        : Number.NaN,
      chilledMinDeci: deciOf(nextText.chilledMinDeci),
      chilledMaxDeci: deciOf(nextText.chilledMaxDeci),
      frozenMaxDeci: deciOf(nextText.frozenMaxDeci),
      ...next,
    });
  const field = (key: keyof typeof text, label: string, decimal = true) => (
    <label className="flex flex-col gap-1 text-sm">
      {label}
      <Input
        inputMode={decimal ? "decimal" : "numeric"}
        value={text[key]}
        disabled={disabled}
        onChange={(event) => {
          const nextText = { ...text, [key]: event.target.value };
          setText(nextText);
          emit({}, nextText);
        }}
      />
    </label>
  );
  return (
    <div id={id} className="flex w-full flex-col gap-3">
      <label className="flex items-center gap-2 text-sm">
        <Switch
          checked={value.required}
          disabled={disabled}
          onCheckedChange={(required) => emit({ required })}
        />
        Refuse to send cold orders out without a passed check
      </label>
      <div className="grid gap-2 sm:grid-cols-2">
        {field("maxAgeMinutes", "A check counts for (minutes)", false)}
        {field("frozenMaxDeci", "Frozen box at most (°C)")}
        {field("chilledMinDeci", "Chilled box at least (°C)")}
        {field("chilledMaxDeci", "Chilled box at most (°C)")}
      </div>
    </div>
  );
}

/** PRD-02: how many same-weekday weeks the forecast averages and the safety margin on top. */
export function ProductionPlanningEditor({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: ProductionPlanningConfig;
  onChange: (value: ProductionPlanningConfig) => void;
  disabled?: boolean;
}) {
  const [weeks, setWeeks] = useState(String(value.lookbackWeeks));
  const [safety, setSafety] = useState(formatPercentBp(value.safetyBp));
  const emit = (nextWeeks: string, nextSafety: string) => {
    let safetyBp = Number.NaN;
    try {
      safetyBp = parsePercentBp(nextSafety);
    } catch {
      safetyBp = Number.NaN;
    }
    onChange({
      lookbackWeeks: /^\d+$/.test(nextWeeks.trim()) ? Number(nextWeeks) : Number.NaN,
      safetyBp,
    });
  };
  return (
    <div id={id} className="grid w-full gap-2 sm:grid-cols-2">
      <label className="flex flex-col gap-1 text-sm">
        Weeks of the same weekday
        <Input
          inputMode="numeric"
          value={weeks}
          disabled={disabled}
          onChange={(event) => {
            setWeeks(event.target.value);
            emit(event.target.value, safety);
          }}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Safety margin (%)
        <Input
          inputMode="decimal"
          value={safety}
          disabled={disabled}
          onChange={(event) => {
            setSafety(event.target.value);
            emit(weeks, event.target.value);
          }}
        />
      </label>
    </div>
  );
}

const GATEWAY_LABELS: Readonly<Record<PaymentGateway, string>> = {
  ...PAYMENT_GATEWAY_LABELS,
  sslcommerz: "SSLCOMMERZ (cards and banks)",
};

/** INT-01 (D-170): the gateways a shopper may pay an online order through; none turns it off. */
export function GatewaysEditor({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: readonly PaymentGateway[];
  onChange: (value: PaymentGateway[]) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset id={id} className="grid grid-cols-1 gap-1 sm:grid-cols-3">
      <legend className="sr-only">Online payment gateways</legend>
      {PAYMENT_GATEWAYS.map((gateway) => (
        <label
          key={gateway}
          className="flex min-h-11 items-center gap-2 rounded-md px-2 text-sm hover:bg-accent/50"
        >
          <Checkbox
            checked={value.includes(gateway)}
            disabled={disabled}
            onCheckedChange={(next) =>
              onChange(
                next === true
                  ? PAYMENT_GATEWAYS.filter((entry) => entry === gateway || value.includes(entry))
                  : value.filter((entry) => entry !== gateway),
              )
            }
          />
          {GATEWAY_LABELS[gateway]}
        </label>
      ))}
    </fieldset>
  );
}

/**
 * ONL-18, INT-03 (D-171): the couriers a branch ships with, in the order it prefers them. Ticked
 * ones come first in that order; the arrow moves one up.
 */
export function CouriersEditor({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: readonly CourierProvider[];
  onChange: (value: CourierProvider[]) => void;
  disabled?: boolean;
}) {
  const rows = [...value, ...COURIER_PROVIDERS.filter((courier) => !value.includes(courier))];
  const moveUp = (index: number) => {
    const next = [...value];
    const [moved] = next.splice(index, 1);
    if (moved) next.splice(index - 1, 0, moved);
    onChange(next);
  };
  return (
    <fieldset id={id} className="flex flex-col gap-1">
      <legend className="sr-only">Couriers for out-of-area orders</legend>
      <ol className="flex flex-col gap-1">
        {rows.map((courier) => {
          const index = value.indexOf(courier);
          const chosen = index >= 0;
          return (
            <li
              key={courier}
              className="flex min-h-11 items-center gap-2 rounded-md px-2 text-sm hover:bg-accent/50"
            >
              <label className="flex flex-1 items-center gap-2">
                <Checkbox
                  checked={chosen}
                  disabled={disabled}
                  onCheckedChange={(next) =>
                    onChange(
                      next === true
                        ? [...value, courier]
                        : value.filter((entry) => entry !== courier),
                    )
                  }
                />
                {COURIER_PROVIDER_LABELS[courier]}
                {index === 0 ? (
                  <span className="text-xs text-muted-foreground">(first choice)</span>
                ) : null}
              </label>
              {index > 0 ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={disabled}
                  aria-label={`Prefer ${COURIER_PROVIDER_LABELS[courier]} over ${COURIER_PROVIDER_LABELS[value[index - 1] ?? courier]}`}
                  onClick={() => moveUp(index)}
                >
                  <ArrowUp aria-hidden />
                </Button>
              ) : null}
            </li>
          );
        })}
      </ol>
    </fieldset>
  );
}

/** ONL-18 (D-171): the branch's district; parcels there pay the inside-district courier fee. */
export function DistrictSelect({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: string | null;
  onChange: (value: string | null) => void;
  disabled?: boolean;
}) {
  return (
    <SelectControl
      id={id}
      value={value ?? ""}
      onChange={(district) => onChange(district === "" ? null : district)}
      placeholder="Not set"
      noneLabel="Not set"
      disabled={disabled}
      options={BD_DISTRICTS.map((district) => ({ value: district, label: district }))}
    />
  );
}

/** A new merchant account: the acquirer fills in the rest. */
const NEW_QR_MERCHANT: BanglaQrMerchant = {
  tag: "26",
  guid: "",
  merchantId: "",
  mcc: "5411",
  merchantName: "",
  city: "",
  callback: true,
  subMerchantId: null,
};

const SUB_MERCHANT_MAX = 25;

type QrTextField = Exclude<keyof BanglaQrMerchant, "callback" | "subMerchantId">;

const QR_FIELDS: readonly {
  key: QrTextField;
  label: string;
  hint: string;
  maxLength: number;
  mono?: boolean;
}[] = [
  {
    key: "merchantName",
    label: "Merchant name",
    hint: "As the payer's app shows it",
    maxLength: 25,
  },
  { key: "city", label: "City", hint: "Up to 15 letters", maxLength: 15 },
  { key: "merchantId", label: "Merchant id", hint: "From the acquirer", maxLength: 25, mono: true },
  {
    key: "mcc",
    label: "Category code (MCC)",
    hint: "5411 for a grocery",
    maxLength: 4,
    mono: true,
  },
  {
    key: "tag",
    label: "Account tag",
    hint: "26 to 51, from the acquirer",
    maxLength: 2,
    mono: true,
  },
  {
    key: "guid",
    label: "Acquirer id (GUID)",
    hint: "From the acquirer",
    maxLength: 32,
    mono: true,
  },
];

/**
 * INT-02, POS-25 (D-170): the merchant account dynamic Bangla QR codes pay into. Off, the counters
 * show the static QR picture and the cashier types the payment's reference.
 */
export function QrMerchantEditor({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: BanglaQrMerchant | null;
  onChange: (value: BanglaQrMerchant | null) => void;
  disabled?: boolean;
}) {
  const set = (patch: Partial<BanglaQrMerchant>) =>
    onChange({ ...(value ?? NEW_QR_MERCHANT), ...patch });
  return (
    <div id={id} className="flex w-full flex-col gap-3">
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <Switch
          checked={value !== null}
          disabled={disabled}
          onCheckedChange={(checked) => onChange(checked ? (value ?? NEW_QR_MERCHANT) : null)}
        />
        Show a dynamic QR with the bill amount at the counters
      </label>
      {value ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {QR_FIELDS.map((field) => (
              <label key={field.key} className="flex flex-col gap-1 text-sm">
                {field.label}
                <Input
                  value={value[field.key]}
                  maxLength={field.maxLength}
                  autoComplete="off"
                  disabled={disabled}
                  className={cn(field.mono && "font-mono")}
                  onChange={(event) => set({ [field.key]: event.target.value })}
                />
                <span className="text-xs text-muted-foreground">{field.hint}</span>
              </label>
            ))}
            <label className="flex flex-col gap-1 text-sm">
              Outlet (sub-merchant) id
              <Input
                value={value.subMerchantId ?? ""}
                maxLength={SUB_MERCHANT_MAX}
                autoComplete="off"
                disabled={disabled}
                className="font-mono"
                onChange={(event) =>
                  set({
                    subMerchantId: event.target.value.trim() === "" ? null : event.target.value,
                  })
                }
              />
              <span className="text-xs text-muted-foreground">
                From the acquirer, when this outlet shares the business&apos;s merchant account
              </span>
            </label>
          </div>
          <label className="flex min-h-11 items-start gap-3 text-sm">
            <Switch
              checked={value.callback}
              disabled={disabled}
              onCheckedChange={(callback) => set({ callback })}
              className="mt-0.5"
            />
            <span className="flex flex-col gap-0.5">
              The acquirer confirms each payment to us
              <span className="text-xs text-muted-foreground">
                On: the till sees the payment by itself and only a supervisor can confirm one by
                hand. Off: the cashier confirms each with the transaction id the payer&apos;s app
                shows.
              </span>
            </span>
          </label>
        </>
      ) : null}
    </div>
  );
}

const NEW_BANK_ACCOUNT: RepaymentBankAccount = {
  bankName: "",
  branchName: "",
  accountName: "",
  accountNumber: "",
  routingNumber: null,
};

const BANK_FIELD_MAX = 80;

const BANK_FIELDS: readonly (keyof RepaymentBankAccount)[] = [
  "bankName",
  "branchName",
  "accountName",
  "accountNumber",
  "routingNumber",
];
const MONO_BANK_FIELDS: ReadonlySet<keyof RepaymentBankAccount> = new Set([
  "accountNumber",
  "routingNumber",
]);

/**
 * CRD-19 (D-201): the account credit customers may transfer their dues to. Off, bank transfers
 * are not offered; they pay by bKash, Nagad, card or Bangla QR, or at the shop.
 */
export function BankAccountEditor({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: RepaymentBankAccount | null;
  onChange: (value: RepaymentBankAccount | null) => void;
  disabled?: boolean;
}) {
  const set = (key: keyof RepaymentBankAccount, text: string) =>
    onChange({
      ...(value ?? NEW_BANK_ACCOUNT),
      [key]: key === "routingNumber" && text.trim() === "" ? null : text,
    });
  return (
    <div id={id} className="flex w-full flex-col gap-3">
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <Switch
          checked={value !== null}
          disabled={disabled}
          onCheckedChange={(checked) => onChange(checked ? (value ?? NEW_BANK_ACCOUNT) : null)}
        />
        Customers can pay their dues by bank transfer
      </label>
      {value ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {BANK_FIELDS.map((key) => (
            <label key={key} className="flex flex-col gap-1 text-sm">
              {BANK_ACCOUNT_FIELD_LABELS[key]}
              {key === "routingNumber" ? " (optional)" : ""}
              <Input
                value={value[key] ?? ""}
                maxLength={BANK_FIELD_MAX}
                autoComplete="off"
                disabled={disabled}
                className={cn(MONO_BANK_FIELDS.has(key) && "font-mono")}
                onChange={(event) => set(key, event.target.value)}
              />
            </label>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** BIZ-03, BIZ-04, SRM-06: a setting made of a few numbers and switches (config-fields.ts). */
export function ConfigFieldsEditor({
  id,
  kind,
  value,
  onChange,
  disabled,
}: {
  id: string;
  kind: ConfigKind;
  value: Readonly<Record<string, number | boolean>>;
  onChange: (value: Record<string, number | boolean>) => void;
  disabled?: boolean;
}) {
  const [texts, setTexts] = useState(() => configTexts(kind, value));
  const [switches, setSwitches] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(
      CONFIG_FIELDS[kind]
        .filter((field) => field.kind === "switch")
        .map((field) => [field.key, value[field.key] === true]),
    ),
  );
  return (
    <div id={id} className="grid w-full gap-2 sm:grid-cols-2">
      {CONFIG_FIELDS[kind].map((field) =>
        field.kind === "switch" ? (
          <label
            key={field.key}
            className="flex items-center justify-between gap-2 text-sm sm:col-span-2"
          >
            {field.label}
            <Switch
              checked={switches[field.key] ?? false}
              disabled={disabled}
              onCheckedChange={(checked) => {
                const next = { ...switches, [field.key]: checked };
                setSwitches(next);
                onChange(configValue(kind, texts, next));
              }}
            />
          </label>
        ) : (
          <label key={field.key} className="flex flex-col gap-1 text-sm">
            {field.label}
            <Input
              inputMode={CONFIG_INPUT_MODES[field.kind]}
              value={texts[field.key] ?? ""}
              disabled={disabled}
              onChange={(event) => {
                const next = { ...texts, [field.key]: event.target.value };
                setTexts(next);
                onChange(configValue(kind, next, switches));
              }}
            />
          </label>
        ),
      )}
    </div>
  );
}

/** The latest a time input can close the window before midnight is ticked. */
const LAST_MINUTE = "23:59";

/** NTF-06: the hours promotional messages may go out, Asia/Dhaka. */
export function SendWindowEditor({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: SendWindow;
  onChange: (value: SendWindow) => void;
  disabled?: boolean;
}) {
  const midnight = value.to === UNTIL_MIDNIGHT;
  return (
    <div id={id} className="flex w-full flex-col gap-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm">
          From
          <Input
            type="time"
            value={value.from}
            disabled={disabled}
            onChange={(event) => onChange({ ...value, from: event.target.value })}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Until
          <Input
            type="time"
            value={midnight ? "" : value.to}
            disabled={disabled || midnight}
            onChange={(event) => onChange({ ...value, to: event.target.value })}
          />
        </label>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <Checkbox
          checked={midnight}
          disabled={disabled}
          onCheckedChange={(checked) =>
            onChange({ ...value, to: checked === true ? UNTIL_MIDNIGHT : LAST_MINUTE })
          }
        />
        Until midnight
      </label>
    </div>
  );
}

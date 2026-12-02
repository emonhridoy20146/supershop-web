"use client";

import {
  PAYMENT_ACCOUNT_METHODS,
  PAYMENT_METHOD_LABELS,
  COUNTER_PAYMENT_METHODS,
  type PaymentAccount,
  type PaymentAccountMethod,
  type FileDto,
  type PaymentMethod,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { ImageIcon, Plus, Trash2 } from "lucide-react";
import Image from "next/image";
import { ImageUploadButton } from "@/components/image-upload";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { SelectControl } from "./form-controls";

/** ORG-07: which payment methods the counters take; cash always. */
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

export interface QrImage {
  readonly method: PaymentAccountMethod;
  readonly fileId: string;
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

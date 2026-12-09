import {
  renderSmsTemplate,
  SMS_TEMPLATES,
  smsSegments,
  unknownSmsPlaceholders,
  type SmsBudgetDto,
  type SmsPurpose,
  type SmsStatus,
  type SmsTemplateKey,
} from "@supershop/shared";

export type Tone = "neutral" | "success" | "warning" | "destructive" | "info";

export const SMS_STATUS_LABELS: Readonly<Record<SmsStatus, string>> = {
  queued: "Queued",
  sent: "Sent",
  delivered: "Delivered",
  failed: "Failed",
  skipped: "Skipped",
};

export const STATUS_TONES: Readonly<Record<SmsStatus, Tone>> = {
  queued: "info",
  sent: "neutral",
  delivered: "success",
  failed: "destructive",
  skipped: "warning",
};

export const SMS_PURPOSE_LABELS: Readonly<Record<SmsPurpose, string>> = {
  otp: "Sign-in code",
  transactional: "Service",
  marketing: "Marketing",
};

/** The template's name, or the stored key for one this web does not know yet. */
export function templateLabel(key: string): string {
  return (SMS_TEMPLATES as Readonly<Record<string, { label: string }>>)[key]?.label ?? key;
}

/** How full the month's budget is: fine below 80 %, a warning from 80 %, spent at 100 %. */
export function budgetTone(budget: Pick<SmsBudgetDto, "budgetPaisa" | "usedBp">): Tone {
  if (budget.budgetPaisa === 0) return "neutral";
  if (budget.usedBp >= 10_000) return "destructive";
  if (budget.usedBp >= 8000) return "warning";
  return "success";
}

/** Example values for each placeholder, so a template can be read as the customer sees it. */
const SAMPLE_VALUES: Readonly<Record<string, string>> = {
  shop: "SuperShop",
  code: "482913",
  minutes: "5",
  name: "Rahima",
  order: "ON-000123",
  total: "Tk 1,250.00",
  slot: "today 5-7 pm",
  rider: "Karim (01711-000000)",
  amount: "Tk 3,400.00",
  due_date: "15 Dec 2026",
  invoice: "BMN-1-2627-000045",
  link: "https://shop.example/r/AbC123",
  date: "30 Nov",
  sales: "Tk 85,420.00",
  bills: "212",
  cash: "Tk 41,300.00",
  receivable: "Tk 12,900.00",
};

/** The template as a customer would read it, with example values. */
export function templatePreview(body: string): string {
  return renderSmsTemplate(body, SAMPLE_VALUES);
}

/** "1 SMS part" or "3 SMS parts", for the preview. */
export function partsText(text: string): string {
  const parts = smsSegments(text);
  return `${parts} SMS part${parts === 1 ? "" : "s"}`;
}

/** Why a template text cannot be saved, or null. */
export function templateProblem(key: SmsTemplateKey, body: string): string | null {
  const text = body.trim();
  if (!text) return "Write the message, or restore the default";
  if (text.length > 480) return "Keep it to 480 characters";
  const unknown = unknownSmsPlaceholders(key, text);
  if (unknown.length > 0)
    return `This message cannot use ${unknown.map((name) => `{${name}}`).join(", ")}`;
  return null;
}

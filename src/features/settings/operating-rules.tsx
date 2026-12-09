"use client";

import {
  E_RECEIPT_CHANNELS,
  PAY_LINK_CHANNELS,
  type PayLinkChannel,
  formatPercentBp,
  formatQty,
  milliQty,
  paisa,
  E_RECEIPT_CHANNEL_LABELS,
  PAYMENT_METHOD_LABELS,
  COURIER_BLOCK_REASON_LABELS,
  type CourierAllowableReason,
  type PaymentAccount,
  type EReceiptChannel,
  type PaymentMethod,
  parsePercentBp,
  parseQty,
  SETTING_DEFINITIONS,
  type Paisa,
  type SettingDto,
  type SettingGroup,
  FARM_GRADES,
  formatBDT,
  type FarmGradeFactors,
  type DockConfig,
  type SendWindow,
  type ColdMonitoringConfig,
  type DispatchCheckConfig,
  type ProductionPlanningConfig,
  type TicketSla,
  formatTemperature,
  type MatchTolerance,
  type RailLimits,
  PAYMENT_GATEWAY_LABELS,
  type BanglaQrMerchant,
  type RepaymentBankAccount,
  type PaymentGateway,
  COURIER_PROVIDER_LABELS,
  type CourierProvider,
  CREDIT_ACCOUNT_TYPE_LABELS,
  type CreditAccountType,
  type Role,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, RotateCcw } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/misc";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { closedDaysText } from "@/features/supplier-proposals/model";
import { errorMessage, isStale, useAllBranches } from "./common";
import { SelectControl } from "./form-controls";
import {
  BANK_ACCOUNT_FIELD_LABELS,
  type Geofence,
  type QrImage,
  roleNames,
  sendWindowText,
} from "./structured-settings-model";
import { CONFIG_ERRORS, CONFIG_SETTINGS, configSummary, type ConfigKind } from "./config-fields";
import { TicketSlaEditor } from "./ticket-sla";
import { TICKET_SLA_ERROR, ticketSlaSummary } from "./ticket-sla-model";
import {
  IP_ALLOWLIST_ERROR,
  ipAllowListSummary,
  ROLE_LIFETIMES_ERROR,
  roleLifetimesSummary,
  type IpAllowList,
  type RoleLifetime,
} from "./access-rules-model";
import { cashAccountLabel, useCashAccounts } from "@/features/cash/api";
import { PAY_LINK_CHANNEL_LABELS } from "@/features/orders/pay-link-model";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { queryKeys } from "@/lib/query";

/**
 * The structured editors (lists, pictures, objects) load in a chunk of their own after the page
 * shows its rules (05 §11): the route's first load stays within its JavaScript allowance.
 */
const loadEditors = () => import("./structured-settings");
const editorLoading = () => <Skeleton className="h-10 w-full" />;
// 06 §12a editors load with the setting that uses them (05 §11).
const IpAllowListEditor = dynamic(async () => (await import("./access-rules")).IpAllowListEditor, {
  loading: editorLoading,
});
const RoleLifetimesEditor = dynamic(
  async () => (await import("./access-rules")).RoleLifetimesEditor,
  { loading: editorLoading },
);
const AccountsEditor = dynamic(() => loadEditors().then((m) => m.AccountsEditor), {
  loading: editorLoading,
});
const ImageEditor = dynamic(() => loadEditors().then((m) => m.ImageEditor), {
  loading: editorLoading,
});
const GeofenceEditor = dynamic(() => loadEditors().then((m) => m.GeofenceEditor), {
  loading: editorLoading,
});
const GradeFactorsEditor = dynamic(() => loadEditors().then((m) => m.GradeFactorsEditor), {
  loading: editorLoading,
});
const DockConfigEditor = dynamic(() => loadEditors().then((m) => m.DockConfigEditor), {
  loading: editorLoading,
});
const SendWindowEditor = dynamic(() => loadEditors().then((m) => m.SendWindowEditor), {
  loading: editorLoading,
});
const ColdMonitoringEditor = dynamic(() => loadEditors().then((m) => m.ColdMonitoringEditor), {
  loading: editorLoading,
});
const ColdDispatchCheckEditor = dynamic(
  () => loadEditors().then((m) => m.ColdDispatchCheckEditor),
  { loading: editorLoading },
);
const ProductionPlanningEditor = dynamic(
  () => loadEditors().then((m) => m.ProductionPlanningEditor),
  { loading: editorLoading },
);
const MatchToleranceEditor = dynamic(() => loadEditors().then((m) => m.MatchToleranceEditor), {
  loading: editorLoading,
});
const RailLimitsEditor = dynamic(() => loadEditors().then((m) => m.RailLimitsEditor), {
  loading: editorLoading,
});
const ImagesEditor = dynamic(() => loadEditors().then((m) => m.ImagesEditor), {
  loading: editorLoading,
});
const MethodsEditor = dynamic(() => loadEditors().then((m) => m.MethodsEditor), {
  loading: editorLoading,
});
const CourierAllowedEditor = dynamic(() => loadEditors().then((m) => m.CourierAllowedEditor), {
  loading: editorLoading,
});
const QrImagesEditor = dynamic(() => loadEditors().then((m) => m.QrImagesEditor), {
  loading: editorLoading,
});
const CouriersEditor = dynamic(() => loadEditors().then((m) => m.CouriersEditor), {
  loading: editorLoading,
});
const DistrictSelect = dynamic(() => loadEditors().then((m) => m.DistrictSelect), {
  loading: editorLoading,
});
const GatewaysEditor = dynamic(() => loadEditors().then((m) => m.GatewaysEditor), {
  loading: editorLoading,
});
const QrMerchantEditor = dynamic(() => loadEditors().then((m) => m.QrMerchantEditor), {
  loading: editorLoading,
});
const BankAccountEditor = dynamic(() => loadEditors().then((m) => m.BankAccountEditor), {
  loading: editorLoading,
});
const ConfigFieldsEditor = dynamic(() => loadEditors().then((m) => m.ConfigFieldsEditor), {
  loading: editorLoading,
});
const AccountTypesEditor = dynamic(() => loadEditors().then((m) => m.AccountTypesEditor), {
  loading: editorLoading,
});
const StaffRolesEditor = dynamic(() => loadEditors().then((m) => m.StaffRolesEditor), {
  loading: editorLoading,
});
const ChannelsEditor = dynamic(() => loadEditors().then((m) => m.ChannelsEditor<string>), {
  loading: editorLoading,
});

export const GROUP_LABELS: Readonly<Record<SettingGroup, { title: string; description: string }>> =
  {
    sales: { title: "Selling", description: "Cash rounding, selling without stock and returns." },
    pos: { title: "Till and scales", description: "Barcodes printed by weighing scales." },
    credit: {
      title: "Credit (baki)",
      description: "Manager approvals over the limit and offline credit.",
    },
    loyalty: {
      title: "Loyalty and referrals",
      description:
        "How customers earn and spend points, how membership tiers and RFM scores are worked out, and the referral programme's rewards.",
    },
    purchasing: {
      title: "Purchasing",
      description: "Cost warnings and input VAT on supplier bills.",
    },
    inventory: {
      title: "Inventory",
      description: "When stock adjustments need a manager's approval.",
    },
    receipt: {
      title: "Receipts",
      description: "What the printed receipt shows and the paper it is printed on.",
    },
    payments: {
      title: "Payment methods",
      description:
        "Methods the counters take, the merchant numbers and QR codes shown to customers, how long gift cards stay valid and the most a customer's wallet may hold.",
    },
    display: {
      title: "Customer display and screens",
      description:
        "What the screen facing the customer shows between bills, and when a silent in-store screen is flagged.",
    },
    online: {
      title: "Online shop",
      description:
        "Whether a branch sells online, store pickup, and how much stock is held back from the website.",
    },
    hr: {
      title: "Staff and attendance",
      description: "When a clock-in counts as late, and where staff may clock in from a phone.",
    },
    sms: {
      title: "SMS",
      description:
        "The monthly SMS budget, what one SMS part costs, the owner's daily summary, how fast campaigns send and how long feedback links stay open.",
    },
    pharmacy: {
      title: "Pharmacy",
      description:
        "Whether a branch sells medicines, how long a prescription stays valid, shelf life on receipt and returns of medicines.",
    },
    security: {
      title: "Sign-in security",
      description:
        "Which staff roles confirm a sign-in with a code by SMS or must use an authenticator app, how long a confirmed device is remembered, which networks the back office works from, how long sign-ins last for some roles, and when the system health page warns.",
    },
    assistant: {
      title: "Staff AI assistant",
      description:
        "Whether staff may ask the AI assistant (off until you turn it on: questions and the records it looks up go to Anthropic's Claude API), how many questions each person may ask a day, and how many report rows it reads.",
    },
  };

const GROUP_ORDER: readonly SettingGroup[] = [
  "sales",
  "pos",
  "loyalty",
  "credit",
  "purchasing",
  "inventory",
  "receipt",
  "payments",
  "display",
  "online",
  "hr",
  "sms",
  "pharmacy",
  "security",
  "assistant",
];

type Kind =
  | "money"
  | "percent"
  | "boolean"
  | "choice"
  | "number"
  | "qty"
  | "text"
  | "longtext"
  | "methods"
  | "accounts"
  | "image"
  | "warehouse"
  | "images"
  | "qrImages"
  | "geofence"
  | "grades"
  | "railLimits"
  | "matchTolerance"
  | "dock"
  | "coldMonitoring"
  | "coldDispatch"
  | "productionPlanning"
  | "ticketSla"
  | "gateways"
  | "qrMerchant"
  | "couriers"
  | "courierAllowed"
  | "district"
  | "channels"
  | "payLinkChannels"
  | "accountTypes"
  | "bankAccount"
  | "settlementAccount"
  | "intakeBranch"
  | "pilotBranch"
  | "sendWindow"
  | "staffRoles"
  | "ipAllowList"
  | "roleLifetimes"
  | ConfigKind;

/** Settings typed as paragraphs: receipt texts and the published online terms (ONL-34). */
const LONG_TEXT: ReadonlySet<string> = new Set([
  "receipt.headerText",
  "receipt.footerText",
  "online.refundPolicy",
  "online.returnPolicy",
  "online.deliveryTerms",
  "online.whatsappAutoReply",
]);

/** WMS-04: the warehouse (DC) a branch is refilled from; none leaves replenishment by hand. */
function WarehouseSelect({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  const branches = useAllBranches("active");
  return (
    <SelectControl
      id={id}
      value={value}
      onChange={onChange}
      placeholder={branches.isPending ? "Loading…" : "None"}
      noneLabel="None"
      disabled={disabled}
      options={(branches.data ?? [])
        .filter((branch) => branch.type === "warehouse")
        .map((branch) => ({ value: branch.id, label: `${branch.code} · ${branch.name}` }))}
    />
  );
}

/**
 * One shop branch: where a new customer's WhatsApp conversation goes (ONL-26, D-208), or the
 * shelf camera pilot store (INT-17, D-218).
 */
function ShopBranchSelect({
  id,
  value,
  onChange,
  disabled,
  noneLabel,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  noneLabel: string;
}) {
  const branches = useAllBranches("active");
  return (
    <SelectControl
      id={id}
      value={value}
      onChange={onChange}
      placeholder={branches.isPending ? "Loading…" : noneLabel}
      noneLabel={noneLabel}
      disabled={disabled}
      options={(branches.data ?? [])
        .filter((branch) => branch.type !== "warehouse")
        .map((branch) => ({ value: branch.id, label: `${branch.code} · ${branch.name}` }))}
    />
  );
}

/** PAY-11 (D-203): the bank account the acquirer pays every outlet's Bangla QR takings into. */
function BankCashAccountSelect({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  const banks = useCashAccounts({ type: "bank", status: "active" });
  return (
    <SelectControl
      id={id}
      value={value}
      onChange={onChange}
      placeholder={banks.isPending ? "Loading…" : "None"}
      noneLabel="None"
      disabled={disabled}
      options={(banks.data ?? []).map((bank) => ({
        value: bank.id,
        label: cashAccountLabel(bank),
      }))}
    />
  );
}

/** How a setting is edited, from its key and default value. */
export function kindOf(key: string, value: unknown): Kind {
  if (typeof value === "boolean") return "boolean";
  if (key === "payments.enabledMethods") return "methods";
  if (key === "payments.accounts") return "accounts";
  if (key === "payments.qrImages") return "qrImages";
  if (key === "display.logoFileId") return "image";
  if (key === "inventory.replenishFromWarehouseId") return "warehouse";
  if (key === "display.idleImageFileIds") return "images";
  if (key === "hr.clockInGeofence") return "geofence";
  if (key === "purchasing.farmGradeFactorsBp") return "grades";
  if (key === "payments.railLimits") return "railLimits";
  if (key === "payments.onlineGateways") return "gateways";
  if (key === "payments.banglaQrMerchant") return "qrMerchant";
  if (key === "online.couriers") return "couriers";
  if (key === "online.courierAllowedHazards") return "courierAllowed";
  if (key === "online.courierHomeDistrict") return "district";
  if (key === "purchasing.matchTolerance") return "matchTolerance";
  if (key === "purchasing.dock") return "dock";
  if (key === "inventory.coldMonitoring") return "coldMonitoring";
  if (key === "online.coldDispatchCheck") return "coldDispatch";
  if (key === "inventory.productionPlanning") return "productionPlanning";
  if (key === "sales.ticketSlaHours") return "ticketSla";
  if (key === "receipt.eReceiptChannels") return "channels";
  if (key === "payments.payLinkChannels") return "payLinkChannels";
  if (key === "credit.monthInvoiceAccountTypes") return "accountTypes";
  if (key === "credit.repaymentBankAccount") return "bankAccount";
  if (key === "payments.banglaQrSettlementAccountId") return "settlementAccount";
  if (key === "online.whatsappIntakeBranchId") return "intakeBranch";
  if (key === "inventory.shelfCameraPilotBranchId") return "pilotBranch";
  if (key === "sms.promoSendWindow") return "sendWindow";
  if (key === "security.backOfficeIpAllowList") return "ipAllowList";
  if (key === "security.roleSessionLifetimes") return "roleLifetimes";
  if (key in ROLE_LIST_SETTINGS) return "staffRoles";
  const config = CONFIG_SETTINGS[key];
  if (config) return config;
  if (CHOICE_KEYS.has(key)) return "choice";
  if (LONG_TEXT.has(key)) return "longtext";
  if (NUMERIC_CHOICES.has(key) || key === "pos.scaleBarcodeValue") return "choice";
  if (key.endsWith("Paisa")) return "money";
  if (key.endsWith("Bp")) return "percent";
  if (key.endsWith("Milli")) return "qty";
  if (typeof value === "number") return "number";
  return "text";
}

const CONFIG_KINDS: ReadonlySet<Kind> = new Set(Object.values(CONFIG_SETTINGS));

function isConfigKind(kind: Kind): kind is ConfigKind {
  return CONFIG_KINDS.has(kind);
}

/** Settings picked from a fixed list (CHOICES). */
const CHOICE_KEYS: ReadonlySet<string> = new Set([
  "purchasing.labelNonCompliance",
  "sales.electronicRefundMethod",
  "purchasing.psrMissing",
  "sales.belowDeclaredPrice",
  "hr.absenceDeductionMethod",
  "online.deliveryProof",
  "purchasing.otbControl",
]);

/** Kinds edited as a value (a list or a file) rather than typed text. */
const STRUCTURED: ReadonlySet<Kind> = new Set([
  "methods",
  "accounts",
  "image",
  "images",
  "qrImages",
  "geofence",
  "grades",
  "railLimits",
  "matchTolerance",
  "dock",
  "coldMonitoring",
  "coldDispatch",
  "productionPlanning",
  "ticketSla",
  "ipAllowList",
  "roleLifetimes",
  "gateways",
  "qrMerchant",
  "couriers",
  "courierAllowed",
  "district",
  "channels",
  "payLinkChannels",
  "accountTypes",
  "bankAccount",
  "settlementAccount",
  "intakeBranch",
  "pilotBranch",
  "forecasting",
  "assortmentRules",
  "scoreWeights",
  "darkStoreSla",
  "courierRisk",
  "dueReminders",
  "healthThresholds",
  "dataRetention",
  "sendWindow",
  "staffRoles",
]);

/** AUTH-03, OPS-10: role lists picked from the staff roles, with what an empty list means. */
const ROLE_LIST_SETTINGS: Readonly<Record<string, { legend: string; none: string }>> = {
  "security.staffSecondFactorRoles": {
    legend: "Roles that confirm sign-in with an SMS code",
    none: "No role (no SMS code at sign-in)",
  },
  "security.totpRequiredRoles": {
    legend: "Roles that must use an authenticator app",
    none: "No role (the authenticator app is optional)",
  },
};

/** Settings with a screen of their own (a table of values), linked from here instead. */
export const OWN_SCREEN: Readonly<Record<string, { href: string; screen: string }>> = {
  "credit.provisionRatesBp": { href: "/credit/provisions", screen: "Doubtful-debt provision" },
};

const NUMERIC_CHOICES = new Set(["sales.cashRoundingStepPaisa", "receipt.paperWidthMm"]);

const CHOICES: Readonly<Record<string, readonly { value: string; label: string }[]>> = {
  "receipt.paperWidthMm": [
    { value: "80", label: "80 mm roll" },
    { value: "58", label: "58 mm roll" },
  ],
  "sales.cashRoundingStepPaisa": [
    { value: "1", label: "No rounding (to the paisa)" },
    { value: "50", label: "To 50 paisa" },
    { value: "100", label: "To ৳1" },
    { value: "500", label: "To ৳5" },
    { value: "1000", label: "To ৳10" },
  ],
  "pos.scaleBarcodeValue": [
    { value: "weight", label: "The weight" },
    { value: "price", label: "The price" },
  ],
  "sales.electronicRefundMethod": [
    { value: "cash", label: "Cash from the drawer" },
    { value: "store_credit", label: "Store credit" },
    { value: "original_method_manual", label: "Back by the same method (sent by staff)" },
  ],
  "purchasing.psrMissing": [
    { value: "higher_rate", label: "Deduct TDS at the higher rate" },
    { value: "block", label: "Refuse the payment until the PSR is recorded" },
  ],
  "sales.belowDeclaredPrice": [
    { value: "refuse", label: "Refuse until a new declaration is filed" },
    { value: "warn", label: "Allow, with a warning" },
  ],
  "hr.absenceDeductionMethod": [
    { value: "basic_days_in_month", label: "Basic ÷ days in the month" },
    { value: "basic_30", label: "Basic ÷ 30" },
    { value: "gross_30", label: "Gross ÷ 30" },
  ],
  "purchasing.labelNonCompliance": [
    { value: "quarantine", label: "Quarantine them" },
    { value: "block", label: "Refuse to post" },
  ],
  "online.deliveryProof": [
    { value: "otp_or_photo", label: "The customer's code or a doorstep photo" },
    { value: "otp", label: "The customer's code" },
    { value: "photo", label: "A doorstep photo" },
    { value: "none", label: "No proof" },
  ],
  "purchasing.otbControl": [
    { value: "block", label: "Block: only someone allowed to override, who confirms" },
    { value: "warn", label: "Warn: confirm to approve" },
    { value: "off", label: "Off" },
  ],
};

/** The fixed list a "choice" setting is picked from (empty for any other setting). */
export const choicesOf = (key: string): readonly { value: string; label: string }[] =>
  CHOICES[key] ?? [];

/** The merchant account's fields, to name the one the schema refused. */
const QR_FIELD_LABELS: Readonly<Record<string, string>> = {
  tag: "Account tag",
  guid: "Acquirer id",
  merchantId: "Merchant id",
  mcc: "Category code",
  merchantName: "Merchant name",
  city: "City",
  subMerchantId: "Outlet (sub-merchant) id",
};

/** The value typed in the editor, as the setting stores it; an error message when it is not valid. */
export function parseSettingInput(
  key: string,
  kind: Kind,
  text: string,
  money: Paisa | null,
  structured?: unknown,
): { value?: unknown; error?: string } {
  let value: unknown;
  if (STRUCTURED.has(kind)) value = structured;
  else if (kind === "money") value = money;
  else if (kind === "percent") {
    try {
      value = parsePercentBp(text);
    } catch {
      return { error: "Write a percentage, e.g. 10 or 12.5" };
    }
  } else if (kind === "qty") {
    try {
      value = parseQty(text);
    } catch {
      return { error: "Write a quantity, e.g. 1 or 0.5" };
    }
  } else if (kind === "number") {
    if (!/^\d+$/.test(text.trim())) return { error: "Enter a whole number" };
    value = Number(text);
  } else if (kind === "choice") value = NUMERIC_CHOICES.has(key) ? Number(text) : text;
  else if (kind === "warehouse") value = text;
  else value = text.trim();
  const definition = SETTING_DEFINITIONS[key as keyof typeof SETTING_DEFINITIONS];
  const parsed = definition.schema.safeParse(value);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    if (kind === "accounts" && issue && issue.path.length > 1) {
      const field = issue.path[1];
      const message =
        field === "label" && issue.code === "too_small"
          ? "give it a label"
          : field === "number" && issue.code === "too_small"
            ? "enter the number"
            : issue.message;
      return { error: `Line ${Number(issue.path[0]) + 1}: ${message}` };
    }
    if (kind === "geofence")
      return {
        error:
          "Latitude 20–27, longitude 88–93 and a radius of 20–2,000 metres, or clear all three",
      };
    if (kind === "grades") return { error: "Write each grade as a percentage from 0 to 200" };
    if (kind === "railLimits") return { error: "Enter all three amounts" };
    if (kind === "bankAccount") {
      const field = String(issue?.path[0] ?? "") as keyof RepaymentBankAccount;
      return {
        error: `${BANK_ACCOUNT_FIELD_LABELS[field] ?? "Bank account"}: fill it in`,
      };
    }
    if (kind === "settlementAccount") return { error: "Choose an active bank account" };
    if (kind === "intakeBranch" || kind === "pilotBranch") return { error: "Choose a branch" };
    if (kind === "qrMerchant") {
      const field = String(issue?.path[0] ?? "");
      return {
        error: `${QR_FIELD_LABELS[field] ?? "Merchant account"}: ${issue?.message ?? "check it"}`,
      };
    }
    if (kind === "matchTolerance")
      return { error: "A cost tolerance of 0 to 50 % and an amount, or 0" };
    if (kind === "dock")
      return {
        error:
          issue?.path[0] === "closesAt"
            ? "Closing must be after opening"
            : "1–20 bays, slots of 15–240 minutes, and booking 1–90 days ahead",
      };
    if (kind === "coldMonitoring")
      return {
        error:
          "A margin of 0.1–20 °C, escalation after 5–1,440 minutes and a grace of 0–240 minutes",
      };
    if (kind === "productionPlanning")
      return { error: "1 to 12 weeks, and a margin of 0 to 100 %" };
    if (kind === "ticketSla") return { error: TICKET_SLA_ERROR };
    if (kind === "ipAllowList") return { error: IP_ALLOWLIST_ERROR };
    if (kind === "roleLifetimes") return { error: ROLE_LIFETIMES_ERROR };
    if (kind === "sendWindow")
      return { error: "Choose both times; the window ends after it starts, on the same day" };
    if (isConfigKind(kind)) return { error: CONFIG_ERRORS[kind] };
    if (kind === "coldDispatch")
      return {
        error:
          issue?.path[0] === "chilledMaxDeci"
            ? "The highest chilled temperature must be above the lowest"
            : "A check counts for 5–480 minutes; temperatures from −40 to 60 °C",
      };
    if (issue && "minimum" in issue) return { error: `At least ${String(issue.minimum)}` };
    if (issue && "maximum" in issue) return { error: `At most ${String(issue.maximum)}` };
    return { error: issue?.message ?? "Check the value" };
  }
  return { value: parsed.data };
}

/** The description as shown: no feature code in front, no storage units the editor hides. */
export function settingDescription(text: string): string {
  const plain = text
    .replace(/^[A-Z]{2,4}-\d+:\s*/, "")
    .replace(/,? in basis points \(\d+ = \d+ %\)/g, "")
    .replace(/\s*\((basis points|10,000 = the full benchmark|paisa)\)/g, "");
  return plain.charAt(0).toUpperCase() + plain.slice(1);
}

/**
 * A setting's name as the rules page shows it: the editor already shows percent and taka, so
 * "(basis points)" and "(paisa)" are dropped; "(basis points of sales)" reads "(of sales)".
 */
export function settingLabel(text: string): string {
  return text.replace(/\s*\((?:basis points|paisa)\)/g, "").replace(/\(basis points of /g, "(of ");
}

function show(setting: SettingDto, value: unknown) {
  const kind = kindOf(setting.key, setting.defaultValue);
  if (kind === "boolean") return value ? "On" : "Off";
  if (kind === "staffRoles")
    return roleNames(value as Role[]) || (ROLE_LIST_SETTINGS[setting.key]?.none ?? "No role");
  if (kind === "accountTypes") {
    const types = value as CreditAccountType[];
    return types.length > 0
      ? types.map((type) => CREDIT_ACCOUNT_TYPE_LABELS[type]).join(", ")
      : "No account type";
  }
  if (kind === "payLinkChannels")
    return (value as PayLinkChannel[])
      .map((channel) => PAY_LINK_CHANNEL_LABELS[channel])
      .join(" → ");
  if (kind === "channels")
    return (value as EReceiptChannel[])
      .map((channel) => E_RECEIPT_CHANNEL_LABELS[channel])
      .join(" → ");
  if (kind === "methods")
    return (value as PaymentMethod[]).map((method) => PAYMENT_METHOD_LABELS[method]).join(", ");
  if (kind === "accounts") {
    const count = (value as unknown[]).length;
    return count === 0 ? "None" : `${count} number${count === 1 ? "" : "s"}`;
  }
  if (kind === "longtext") return String(value) || "(empty)";
  if (kind === "image") return value ? "A picture" : "None";
  if (kind === "warehouse") return value ? "A warehouse" : "None";
  if (kind === "geofence") {
    const area = value as Geofence | null;
    return area ? `${area.radiusMeters} m around ${area.lat}, ${area.lng}` : "Not set";
  }
  if (kind === "grades") {
    const factors = value as FarmGradeFactors;
    return FARM_GRADES.map((grade) => `${grade} ${formatPercentBp(factors[grade])}%`).join(" · ");
  }
  if (kind === "matchTolerance") {
    const tolerance = value as MatchTolerance;
    return `Cost +${formatPercentBp(tolerance.costBp)}% · invoice ±${formatBDT(paisa(tolerance.amountPaisa))}`;
  }
  if (kind === "dock") {
    const dock = value as DockConfig;
    if (!dock.enabled) return "Off";
    const closed = closedDaysText(dock.closedWeekdays);
    return `${dock.docks} bay${dock.docks === 1 ? "" : "s"} · ${dock.opensAt}–${dock.closesAt} · ${dock.slotMinutes} min slots${closed ? ` · ${closed}` : ""} · ${dock.bookAheadDays} days ahead`;
  }
  if (kind === "coldMonitoring") {
    const config = value as ColdMonitoringConfig;
    return `Critical beyond ${formatTemperature(config.criticalMarginDeci)} · escalate after ${config.escalateAfterMinutes} min · ${config.missedLogGraceMinutes} min grace`;
  }
  if (kind === "ticketSla") return ticketSlaSummary(value as TicketSla);
  if (kind === "ipAllowList") return ipAllowListSummary(value as IpAllowList);
  if (kind === "roleLifetimes") return roleLifetimesSummary(value as RoleLifetime[]);
  if (kind === "sendWindow") return sendWindowText(value as SendWindow);
  if (kind === "productionPlanning") {
    const config = value as ProductionPlanningConfig;
    return `Last ${config.lookbackWeeks} week${config.lookbackWeeks === 1 ? "" : "s"} · +${formatPercentBp(config.safetyBp)}% safety`;
  }
  if (isConfigKind(kind))
    return configSummary(kind, value as Readonly<Record<string, number | boolean>>);
  if (kind === "coldDispatch") {
    const config = value as DispatchCheckConfig;
    return `${config.required ? "Required" : "Recommended"} · within ${config.maxAgeMinutes} min · chilled ${formatTemperature(config.chilledMinDeci)} to ${formatTemperature(config.chilledMaxDeci)} · frozen ${formatTemperature(config.frozenMaxDeci)} or colder`;
  }
  if (kind === "railLimits") {
    const limits = value as RailLimits;
    return `RTGS from ${formatBDT(paisa(limits.rtgsMinPaisa))} · NPSB up to ${formatBDT(paisa(limits.npsbMaxPaisa))} · BEFTN up to ${formatBDT(paisa(limits.beftnMaxPaisa))}`;
  }
  if (kind === "gateways") {
    const gateways = value as PaymentGateway[];
    return gateways.length === 0
      ? "None: online payment is off"
      : gateways.map((gateway) => PAYMENT_GATEWAY_LABELS[gateway]).join(", ");
  }
  if (kind === "couriers") {
    const couriers = value as CourierProvider[];
    return couriers.length === 0
      ? "None: no orders outside the delivery zones"
      : couriers.map((courier) => COURIER_PROVIDER_LABELS[courier]).join(", then ");
  }
  if (kind === "courierAllowed") {
    const allowed = value as CourierAllowableReason[];
    return allowed.length === 0
      ? "Nothing fragile, wet or cold"
      : allowed.map((reason) => COURIER_BLOCK_REASON_LABELS[reason]).join(", ");
  }
  if (kind === "district") return typeof value === "string" ? value : "Not set";
  if (kind === "bankAccount") {
    const account = value as RepaymentBankAccount | null;
    return account
      ? `${account.bankName} · ${account.accountNumber}`
      : "Off: bank transfers are not offered";
  }
  if (kind === "settlementAccount")
    return value ? "A bank account" : "None: each settlement names its account";
  if (kind === "intakeBranch")
    return value ? "A chosen branch" : "The first branch that takes online orders";
  if (kind === "pilotBranch") return value ? "A chosen branch" : "No pilot: shelf cameras are off";
  if (kind === "qrMerchant") {
    const merchant = value as BanglaQrMerchant | null;
    return merchant
      ? `${merchant.merchantName} · ${merchant.merchantId}${merchant.callback ? " · confirmed by the acquirer" : ""}`
      : "Off: the static QR picture";
  }
  if (kind === "images" || kind === "qrImages") {
    const count = (value as unknown[]).length;
    return count === 0 ? "None" : `${count} picture${count === 1 ? "" : "s"}`;
  }
  if (kind === "money") return <Money value={paisa(Number(value))} />;
  if (kind === "percent") return `${formatPercentBp(Number(value))}%`;
  if (kind === "qty") return formatQty(milliQty(Number(value)));
  if (kind === "choice")
    return (
      choicesOf(setting.key).find((choice) => choice.value === String(value))?.label ??
      String(value)
    );
  return String(value);
}

function SettingRow({
  setting,
  branchId,
  canEdit,
}: {
  setting: SettingDto;
  branchId: string;
  canEdit: boolean;
}) {
  const queryClient = useQueryClient();
  const kind = kindOf(setting.key, setting.defaultValue);
  const [text, setText] = useState(
    kind === "percent"
      ? formatPercentBp(Number(setting.value))
      : kind === "qty"
        ? formatQty(milliQty(Number(setting.value)))
        : kind === "money"
          ? ""
          : String(setting.value),
  );
  const [money, setMoney] = useState<Paisa | null>(
    kind === "money" ? paisa(Number(setting.value)) : null,
  );
  const [structured, setStructured] = useState<unknown>(() =>
    STRUCTURED.has(kind) ? setting.value : null,
  );
  const [error, setError] = useState<string | null>(null);
  const atBranch = branchId !== "";
  const wide = (STRUCTURED.has(kind) && kind !== "district") || kind === "longtext";
  const editable = canEdit && (!atBranch || setting.branchOverride);
  const save = useMutation({
    mutationFn: (value: unknown) =>
      api.put<SettingDto>(`/settings/${setting.key}`, {
        value,
        ...(atBranch ? { branchId } : {}),
        ...(setting.updatedAt ? { ifUnmodifiedSince: setting.updatedAt } : {}),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["settings"] }),
  });
  const reset = useMutation({
    mutationFn: () => api.delete<SettingDto>(`/settings/${setting.key}`, { query: { branchId } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["settings"] }),
  });
  const commit = (value: unknown) =>
    save.mutate(value, {
      onSuccess: () => toast.success(`${settingLabel(setting.label)} saved`),
      onError: (failure) =>
        setError(
          isStale(failure)
            ? "Someone else changed this setting; it has been reloaded."
            : errorMessage(failure),
        ),
    });
  const id = `setting-${setting.key.replace(/\./g, "-")}`;
  const dirty = STRUCTURED.has(kind)
    ? JSON.stringify(structured) !== JSON.stringify(setting.value)
    : kind === "money"
      ? money !== setting.value
      : kind === "percent"
        ? text !== formatPercentBp(Number(setting.value))
        : kind === "qty"
          ? text !== formatQty(milliQty(Number(setting.value)))
          : text !== String(setting.value);

  return (
    <li
      className={cn(
        "flex flex-col gap-2 py-4 first:pt-0 last:pb-0",
        !wide && "md:flex-row md:items-start md:justify-between md:gap-6",
      )}
    >
      <div className="flex min-w-0 flex-col gap-1">
        <label htmlFor={id} className="text-sm font-medium">
          {settingLabel(setting.label)}
        </label>
        <p className="text-sm text-muted-foreground">{settingDescription(setting.description)}</p>
        <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {setting.source === "branch" ? (
            <Badge tone="info">This branch</Badge>
          ) : setting.source === "global" ? (
            <Badge tone="neutral">All branches</Badge>
          ) : (
            <Badge tone="neutral">Default</Badge>
          )}
          {atBranch && setting.source === "branch" ? (
            <span>All branches: {show(setting, setting.globalValue ?? setting.defaultValue)}</span>
          ) : null}
          {atBranch && !setting.branchOverride ? <span>Set for all branches only.</span> : null}
        </p>
      </div>
      <div className={cn("flex shrink-0 flex-col gap-1", !wide && "md:w-72 md:items-end")}>
        {kind === "boolean" ? (
          <Switch
            id={id}
            checked={setting.value === true}
            disabled={!editable || save.isPending}
            onCheckedChange={(checked) => commit(checked)}
          />
        ) : (
          <form
            className={cn("flex w-full gap-2", wide ? "flex-col items-start" : "md:justify-end")}
            onSubmit={(event) => {
              event.preventDefault();
              const parsed = parseSettingInput(setting.key, kind, text, money, structured);
              if (parsed.error) return setError(parsed.error);
              setError(null);
              commit(parsed.value);
            }}
          >
            {kind === "courierAllowed" ? (
              <CourierAllowedEditor
                id={id}
                value={structured as CourierAllowableReason[]}
                onChange={(value) => {
                  setError(null);
                  setStructured(value);
                }}
                disabled={!editable}
              />
            ) : kind === "staffRoles" ? (
              <StaffRolesEditor
                id={id}
                legend={ROLE_LIST_SETTINGS[setting.key]?.legend ?? setting.label}
                value={structured as Role[]}
                onChange={(value) => {
                  setError(null);
                  setStructured(value);
                }}
                disabled={!editable}
              />
            ) : kind === "accountTypes" ? (
              <AccountTypesEditor
                id={id}
                value={structured as CreditAccountType[]}
                onChange={(value) => {
                  setError(null);
                  setStructured(value);
                }}
                disabled={!editable}
              />
            ) : kind === "channels" ? (
              <ChannelsEditor
                id={id}
                value={structured as EReceiptChannel[]}
                all={E_RECEIPT_CHANNELS}
                labels={E_RECEIPT_CHANNEL_LABELS}
                legend="E-receipt channels, in the order tried"
                onChange={(value) => {
                  setError(null);
                  setStructured(value);
                }}
                disabled={!editable}
              />
            ) : kind === "payLinkChannels" ? (
              <ChannelsEditor
                id={id}
                value={structured as PayLinkChannel[]}
                all={PAY_LINK_CHANNELS}
                labels={PAY_LINK_CHANNEL_LABELS}
                legend="Payment link channels, in the order tried"
                onChange={(value) => {
                  setError(null);
                  setStructured(value);
                }}
                disabled={!editable}
              />
            ) : kind === "methods" ? (
              <MethodsEditor
                id={id}
                value={structured as PaymentMethod[]}
                onChange={(value) => {
                  setError(null);
                  setStructured(value);
                }}
                disabled={!editable}
              />
            ) : kind === "accounts" ? (
              <div className="w-full">
                <AccountsEditor
                  id={id}
                  value={structured as PaymentAccount[]}
                  onChange={(value) => {
                    setError(null);
                    setStructured(value);
                  }}
                  disabled={!editable}
                />
              </div>
            ) : kind === "image" ? (
              <ImageEditor
                id={id}
                value={structured as string}
                onChange={(value) => {
                  setError(null);
                  setStructured(value);
                }}
                disabled={!editable}
              />
            ) : kind === "images" ? (
              <ImagesEditor
                id={id}
                value={structured as string[]}
                onChange={(value) => {
                  setError(null);
                  setStructured(value);
                }}
                disabled={!editable}
              />
            ) : kind === "qrImages" ? (
              <QrImagesEditor
                id={id}
                value={structured as QrImage[]}
                onChange={(value) => {
                  setError(null);
                  setStructured(value);
                }}
                disabled={!editable}
              />
            ) : kind === "geofence" ? (
              <GeofenceEditor
                id={id}
                value={structured as Geofence | null}
                onChange={(value) => {
                  setError(null);
                  setStructured(value);
                }}
                disabled={!editable}
              />
            ) : kind === "grades" ? (
              <GradeFactorsEditor
                id={id}
                value={structured as FarmGradeFactors}
                onChange={(value) => {
                  setError(null);
                  setStructured(value);
                }}
                disabled={!editable}
              />
            ) : kind === "matchTolerance" ? (
              <MatchToleranceEditor
                id={id}
                value={structured as MatchTolerance}
                onChange={(value) => {
                  setError(null);
                  setStructured(value);
                }}
                disabled={!editable}
              />
            ) : kind === "sendWindow" ? (
              <SendWindowEditor
                id={id}
                value={structured as SendWindow}
                onChange={(value) => {
                  setError(null);
                  setStructured(value);
                }}
                disabled={!editable}
              />
            ) : kind === "dock" ? (
              <DockConfigEditor
                id={id}
                value={structured as DockConfig}
                onChange={(value) => {
                  setError(null);
                  setStructured(value);
                }}
                disabled={!editable}
              />
            ) : kind === "coldMonitoring" ? (
              <ColdMonitoringEditor
                id={id}
                value={structured as ColdMonitoringConfig}
                onChange={(value) => {
                  setError(null);
                  setStructured(value);
                }}
                disabled={!editable}
              />
            ) : kind === "ipAllowList" ? (
              <IpAllowListEditor
                id={id}
                value={structured as IpAllowList}
                onChange={(value) => {
                  setError(null);
                  setStructured(value);
                }}
                disabled={!editable}
              />
            ) : kind === "roleLifetimes" ? (
              <RoleLifetimesEditor
                id={id}
                value={structured as RoleLifetime[]}
                onChange={(value) => {
                  setError(null);
                  setStructured(value);
                }}
                disabled={!editable}
              />
            ) : kind === "ticketSla" ? (
              <TicketSlaEditor
                id={id}
                value={structured as TicketSla}
                onChange={(value) => {
                  setError(null);
                  setStructured(value);
                }}
                disabled={!editable}
              />
            ) : kind === "productionPlanning" ? (
              <ProductionPlanningEditor
                id={id}
                value={structured as ProductionPlanningConfig}
                onChange={(value) => {
                  setError(null);
                  setStructured(value);
                }}
                disabled={!editable}
              />
            ) : isConfigKind(kind) ? (
              <ConfigFieldsEditor
                id={id}
                kind={kind}
                value={structured as Readonly<Record<string, number | boolean>>}
                onChange={(value) => {
                  setError(null);
                  setStructured(value);
                }}
                disabled={!editable}
              />
            ) : kind === "coldDispatch" ? (
              <ColdDispatchCheckEditor
                id={id}
                value={structured as DispatchCheckConfig}
                onChange={(value) => {
                  setError(null);
                  setStructured(value);
                }}
                disabled={!editable}
              />
            ) : kind === "railLimits" ? (
              <RailLimitsEditor
                id={id}
                value={structured as RailLimits}
                onChange={(value) => {
                  setError(null);
                  setStructured(value);
                }}
                disabled={!editable}
              />
            ) : kind === "gateways" ? (
              <GatewaysEditor
                id={id}
                value={structured as PaymentGateway[]}
                onChange={(value) => {
                  setError(null);
                  setStructured(value);
                }}
                disabled={!editable}
              />
            ) : kind === "couriers" ? (
              <CouriersEditor
                id={id}
                value={structured as CourierProvider[]}
                onChange={(value) => {
                  setError(null);
                  setStructured(value);
                }}
                disabled={!editable}
              />
            ) : kind === "district" ? (
              <div className="min-w-0 flex-1 md:w-56 md:flex-none">
                <DistrictSelect
                  id={id}
                  value={structured as string | null}
                  onChange={(value) => {
                    setError(null);
                    setStructured(value);
                  }}
                  disabled={!editable}
                />
              </div>
            ) : kind === "bankAccount" ? (
              <BankAccountEditor
                id={id}
                value={structured as RepaymentBankAccount | null}
                onChange={(value) => {
                  setError(null);
                  setStructured(value);
                }}
                disabled={!editable}
              />
            ) : kind === "settlementAccount" ? (
              <div className="min-w-0 flex-1 md:w-64 md:flex-none">
                <BankCashAccountSelect
                  id={id}
                  value={typeof structured === "string" ? structured : ""}
                  onChange={(value) => {
                    setError(null);
                    setStructured(value === "" ? null : value);
                  }}
                  disabled={!editable}
                />
              </div>
            ) : kind === "intakeBranch" || kind === "pilotBranch" ? (
              <div className="min-w-0 flex-1 md:w-64 md:flex-none">
                <ShopBranchSelect
                  id={id}
                  noneLabel={
                    kind === "pilotBranch"
                      ? "No pilot"
                      : "The first branch that takes online orders"
                  }
                  value={typeof structured === "string" ? structured : ""}
                  onChange={(value) => {
                    setError(null);
                    setStructured(value === "" ? null : value);
                  }}
                  disabled={!editable}
                />
              </div>
            ) : kind === "qrMerchant" ? (
              <QrMerchantEditor
                id={id}
                value={structured as BanglaQrMerchant | null}
                onChange={(value) => {
                  setError(null);
                  setStructured(value);
                }}
                disabled={!editable}
              />
            ) : kind === "longtext" ? (
              <Textarea
                id={id}
                value={text}
                maxLength={500}
                onChange={(event) => {
                  setError(null);
                  setText(event.target.value);
                }}
                disabled={!editable}
                className="w-full"
              />
            ) : kind === "money" ? (
              <MoneyInput
                id={id}
                value={money}
                onChange={(value) => {
                  setError(null);
                  setMoney(value);
                }}
                disabled={!editable}
                className="md:w-40"
              />
            ) : kind === "warehouse" ? (
              <div className="min-w-0 flex-1 md:w-56 md:flex-none">
                <WarehouseSelect
                  id={id}
                  value={text}
                  onChange={(value) => {
                    setError(null);
                    setText(value);
                  }}
                  disabled={!editable}
                />
              </div>
            ) : kind === "choice" ? (
              <div className="min-w-0 flex-1 md:w-56 md:flex-none">
                <SelectControl
                  id={id}
                  value={text}
                  onChange={(value) => {
                    setError(null);
                    setText(value);
                  }}
                  placeholder="Choose"
                  options={choicesOf(setting.key)}
                  disabled={!editable}
                />
              </div>
            ) : (
              <div className="relative w-full md:w-32">
                <Input
                  id={id}
                  value={text}
                  onChange={(event) => {
                    setError(null);
                    setText(event.target.value);
                  }}
                  inputMode={kind === "text" ? "text" : "decimal"}
                  className={cn("text-right tabular-nums", kind === "percent" && "pr-7")}
                  disabled={!editable}
                  aria-invalid={error ? true : undefined}
                />
                {kind === "percent" ? (
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-y-0 right-3 grid place-content-center text-muted-foreground"
                  >
                    %
                  </span>
                ) : null}
              </div>
            )}
            {editable ? (
              <Button
                type="submit"
                variant="outline"
                disabled={!dirty || save.isPending}
                aria-busy={save.isPending}
              >
                Save
              </Button>
            ) : null}
          </form>
        )}
        {error ? (
          <p role="alert" className="text-xs font-medium text-destructive-strong">
            {error}
          </p>
        ) : null}
        {editable && atBranch && setting.source === "branch" ? (
          <Button
            variant="ghost"
            size="sm"
            disabled={reset.isPending}
            onClick={() =>
              reset.mutate(undefined, {
                onSuccess: () => toast.success("This branch now follows the all-branch value"),
                onError: (failure) => setError(errorMessage(failure)),
              })
            }
          >
            <RotateCcw aria-hidden />
            Use the all-branch value
          </Button>
        ) : null}
      </div>
    </li>
  );
}

/** ORG-05 and later groups: the rules the shop runs by, for all branches or one branch. */
export function OperatingRules() {
  const { can } = useSession();
  const branches = useAllBranches("active");
  const [branchId, setBranchId] = useState("");
  const settings = useQuery({
    queryKey: queryKeys.settings(branchId || undefined),
    queryFn: () => api.get<SettingDto[]>("/settings", { query: branchId ? { branchId } : {} }),
  });
  const canEdit = can("settings.update");
  return (
    <>
      <PageHeader
        title="Operating rules"
        description="How selling, the till, loyalty, credit, purchasing and stock work. Some rules can differ by branch."
      />
      <div className="mb-6 flex max-w-md flex-col gap-1.5">
        <label htmlFor="rules-scope" className="text-sm font-medium">
          Showing rules for
        </label>
        <SelectControl
          id="rules-scope"
          value={branchId}
          onChange={setBranchId}
          placeholder="All branches"
          noneLabel="All branches"
          options={(branches.data ?? []).map((branch) => ({
            value: branch.id,
            label: `${branch.code} · ${branch.name}`,
          }))}
        />
      </div>
      {settings.isPending ? (
        <PageSkeleton />
      ) : settings.isError ? (
        <ErrorState error={settings.error} onRetry={() => void settings.refetch()} />
      ) : (
        <div className="flex flex-col gap-6">
          {GROUP_ORDER.map((group) => {
            const rows = settings.data.filter((setting) => setting.group === group);
            if (rows.length === 0) return null;
            return (
              <Card key={group} id={`rules-${group}`}>
                <CardHeader>
                  <CardTitle className="text-base">{GROUP_LABELS[group].title}</CardTitle>
                  <p className="text-sm text-muted-foreground">{GROUP_LABELS[group].description}</p>
                </CardHeader>
                <CardContent>
                  <ul className="flex flex-col divide-y">
                    {rows.map((setting) => {
                      const own = OWN_SCREEN[setting.key];
                      return own ? (
                        <li
                          key={setting.key}
                          className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0 md:flex-row md:items-start md:justify-between md:gap-6"
                        >
                          <div className="flex min-w-0 flex-col gap-1">
                            <span className="text-sm font-medium">
                              {settingLabel(setting.label)}
                            </span>
                            <p className="text-sm text-muted-foreground">
                              {settingDescription(setting.description)}
                            </p>
                          </div>
                          <Button asChild variant="outline" size="sm" className="self-start">
                            <Link href={own.href}>
                              Set on {own.screen}
                              <ArrowRight aria-hidden />
                            </Link>
                          </Button>
                        </li>
                      ) : (
                        <SettingRow
                          key={`${setting.key}-${branchId}-${setting.updatedAt ?? "default"}-${String(setting.value)}`}
                          setting={setting}
                          branchId={branchId}
                          canEdit={canEdit}
                        />
                      );
                    })}
                  </ul>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}

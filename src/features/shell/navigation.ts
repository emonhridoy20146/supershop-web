import type { Permission } from "@supershop/shared";
import {
  Armchair,
  Banknote,
  BarChart3,
  Bell,
  BookOpen,
  Boxes,
  Building2,
  Calculator,
  ClipboardList,
  CreditCard,
  HandCoins,
  Inbox,
  Landmark,
  LayoutDashboard,
  Map,
  MessageSquareText,
  MonitorSmartphone,
  Network,
  Package,
  PiggyBank,
  ReceiptText,
  Scale,
  ScrollText,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  SlidersHorizontal,
  Target,
  Store,
  TicketPercent,
  Timer,
  Truck,
  type LucideIcon,
  UserRound,
  Users,
  Wallet,
  Warehouse,
} from "lucide-react";

/**
 * Navigation of the back office. Only screens that exist are listed; each module adds its entry
 * when its screens ship. `anyOf` hides an entry from people who could not use it (the API still
 * enforces every permission).
 */
export interface NavItem {
  readonly href: string;
  readonly label: string;
  readonly icon: LucideIcon;
  readonly anyOf?: readonly Permission[];
  /** Shown in the phone bottom bar (at most four; the rest go under "More"). */
  readonly primary?: boolean;
  readonly keywords?: readonly string[];
  /** One line on what the screen is for (settings index, command palette). */
  readonly description?: string;
}

export interface NavSection {
  readonly label: string | null;
  readonly items: readonly NavItem[];
}

export const SETTINGS_NAV: readonly NavItem[] = [
  {
    href: "/settings/business",
    label: "Business profile",
    icon: Building2,
    anyOf: ["business.view"],
    keywords: ["bin", "tin", "vat", "logo"],
    description: "Name, logo, contact details, registration numbers and VAT.",
  },
  {
    href: "/settings/rules",
    label: "Operating rules",
    icon: SlidersHorizontal,
    anyOf: ["settings.view"],
    keywords: ["loyalty", "points", "rounding", "returns", "credit", "scale", "vat", "approval"],
    description: "Cash rounding, returns, loyalty points, credit, purchasing and stock rules.",
  },
  {
    href: "/settings/statutory",
    label: "Statutory values",
    icon: Scale,
    anyOf: ["settings.view"],
    keywords: ["vat rate", "vds", "tds", "threshold", "gazette", "sro", "labour", "bonus", "9.1"],
    description:
      "VAT, VDS and TDS rates, thresholds, the return calendar and labour-law values by date.",
  },
  {
    href: "/settings/branches",
    label: "Branches",
    icon: Store,
    anyOf: ["branch.view"],
    keywords: ["shops", "outlets", "number series"],
    description: "Shops with their opening hours, VAT details and number series.",
  },
  {
    href: "/settings/regions",
    label: "Regions",
    icon: Map,
    anyOf: ["branch.view"],
    keywords: ["areas", "zones", "districts"],
    description: "Areas that group branches for prices, reports and access.",
  },
  {
    href: "/settings/terminals",
    label: "Terminals",
    icon: MonitorSmartphone,
    anyOf: ["terminal.view"],
    keywords: ["counters", "pos", "tills"],
    description: "POS counters and the devices registered to them.",
  },
  {
    href: "/settings/users",
    label: "Users",
    icon: Users,
    anyOf: ["user.view"],
    keywords: ["staff", "people", "accounts"],
    description: "Staff accounts, their roles, branches, passwords and PINs.",
  },
  {
    href: "/settings/roles",
    label: "Roles and permissions",
    icon: ShieldCheck,
    anyOf: ["role.view"],
    keywords: ["access", "matrix"],
    description: "What each role may see and do across the system.",
  },
  {
    href: "/settings/sms",
    label: "SMS",
    icon: MessageSquareText,
    anyOf: ["sms.view"],
    keywords: ["text", "message", "budget", "template", "receipt link", "otp"],
    description: "The monthly SMS budget, what each message says, and every SMS sent.",
  },
  {
    href: "/settings/jobs",
    label: "Background jobs",
    icon: Timer,
    anyOf: ["job.view"],
    keywords: ["jobs", "schedule", "worker", "queue", "retry", "dead letter"],
    description: "Scheduled work the system does on its own, its run log and failed runs.",
  },
  {
    href: "/settings/audit",
    label: "Audit log",
    icon: ScrollText,
    anyOf: ["audit.view"],
    keywords: ["history", "changes", "activity"],
    description: "Who changed what and when, with a tamper check.",
  },
];

const settingsPermissions = SETTINGS_NAV.flatMap((item) => item.anyOf ?? []);

export const NAVIGATION: readonly NavSection[] = [
  {
    label: null,
    items: [
      {
        href: "/dashboard",
        label: "Dashboard",
        icon: LayoutDashboard,
        primary: true,
        keywords: ["home", "overview"],
      },
      {
        href: "/approvals",
        label: "Approvals",
        icon: Inbox,
        anyOf: ["notification.view"],
        keywords: ["approve", "reject", "waiting", "inbox", "pending"],
      },
      {
        href: "/notifications",
        label: "Notifications",
        icon: Bell,
        anyOf: ["notification.view"],
        keywords: ["alerts", "low stock", "expiry", "reorder", "unread"],
      },
    ],
  },
  {
    label: "Catalog",
    items: [
      {
        href: "/products",
        label: "Products",
        icon: Package,
        anyOf: ["product.view"],
        primary: true,
        keywords: ["items", "sku", "barcode", "categories", "brands", "prices"],
      },
      {
        href: "/inventory",
        label: "Inventory",
        icon: Boxes,
        anyOf: ["stock.view", "transfer.view", "serial.view"],
        primary: true,
        keywords: ["stock", "transfers", "adjustments", "counts", "repack", "locations"],
      },
      {
        href: "/warehouse",
        label: "Warehouse",
        icon: Warehouse,
        anyOf: [
          "warehouse.view",
          "quality.check",
          "replenishment.request",
          "replenishment.approve",
          "pick.perform",
          "shipment.dispatch",
          "shipment.receive",
          "vehicle.manage",
        ],
        keywords: [
          "bins",
          "put-away",
          "putaway",
          "quality",
          "quarantine",
          "dc",
          "racks",
          "shelves",
          "replenishment",
          "pick list",
          "wave",
          "shipment",
          "gate pass",
          "vehicle",
          "cross-dock",
        ],
      },
    ],
  },
  {
    label: "Purchasing",
    items: [
      {
        href: "/suppliers",
        label: "Suppliers",
        icon: Truck,
        anyOf: ["supplier.view"],
        primary: true,
        keywords: ["vendors", "wholesalers", "payables"],
      },
      {
        href: "/purchasing",
        label: "Purchases",
        icon: ClipboardList,
        anyOf: [
          "po.view",
          "grn.view",
          "purchase_return.view",
          "supplier_payment.view",
          "requisition.create",
          "requisition.approve",
          "rfq.manage",
          "rfq.award",
          "price_list.manage",
          "price_list.approve",
          "rebate.view",
          "claim.manage",
          "consignment.manage",
          "landed_cost.manage",
        ],
        primary: true,
        keywords: [
          "purchase orders",
          "po",
          "requisitions",
          "rfq",
          "quotation",
          "supplier price list",
          "rebate",
          "listing fee",
          "claim",
          "damage",
          "short supply",
          "debit note",
          "asn",
          "shipping notice",
          "consignment",
          "landed cost",
          "freight",
          "customs",
          "sale or return",
          "dispatch",
          "goods receipt",
          "grn",
          "purchase returns",
          "receive",
          "supplier payments",
          "payables",
          "ageing",
          "due",
        ],
      },
    ],
  },
  {
    label: "Sales",
    items: [
      {
        href: "/pos",
        label: "POS",
        icon: ShoppingCart,
        anyOf: ["pos.access"],
        primary: true,
        keywords: ["counter", "till", "sell", "checkout", "cashier", "register"],
      },
      {
        href: "/sales",
        label: "Sales",
        icon: ReceiptText,
        anyOf: ["sale.view"],
        primary: true,
        keywords: ["bills", "invoices", "receipts", "returns", "void", "reprint", "refund"],
      },
      {
        href: "/online-orders",
        label: "Online orders",
        icon: ShoppingBag,
        anyOf: ["order.view"],
        keywords: ["website", "delivery", "pickup", "picking", "rider", "cod", "phone order"],
      },
      {
        href: "/customers",
        label: "Customers",
        icon: UserRound,
        anyOf: ["customer.view_details"],
        primary: true,
        keywords: ["clients", "members", "points", "loyalty", "groups", "phone"],
      },
      {
        href: "/promotions",
        label: "Promotions",
        icon: TicketPercent,
        anyOf: ["promotion.view"],
        primary: true,
        keywords: ["offers", "discounts", "coupons", "deals", "buy one get one", "bundle"],
      },
      {
        href: "/credit",
        label: "Credit",
        icon: CreditCard,
        anyOf: ["credit.view"],
        primary: true,
        keywords: ["baki", "khata", "due", "owes", "limit", "overdue", "collections", "payment"],
      },
      {
        href: "/shifts",
        label: "Shifts",
        icon: Timer,
        anyOf: ["shift.view", "shift.operate"],
        keywords: ["cash", "drawer", "x report", "z report", "float", "counter"],
      },
      {
        href: "/reports",
        label: "Reports",
        icon: BarChart3,
        anyOf: [
          "report.sales",
          "report.stock",
          "report.purchase",
          "report.cashier",
          "report.accounting",
          "report.profit",
          "credit.view",
          "vat.view",
        ],
        keywords: ["figures", "analysis", "over", "short", "variance", "export", "print"],
      },
    ],
  },
  {
    label: "Accounting",
    items: [
      {
        href: "/cash",
        label: "Cash and bank",
        icon: Wallet,
        anyOf: ["cash_account.view", "bank_rec.manage", "petty_cash.manage"],
        keywords: [
          "petty cash",
          "imprest",
          "float",
          "bank statement",
          "reconciliation",
          "safe",
          "bank",
          "deposit",
          "transfer",
          "bkash",
          "nagad",
          "wallet",
          "verify",
          "cash position",
        ],
      },
      {
        href: "/accounting/accounts",
        label: "Chart of accounts",
        icon: Landmark,
        anyOf: ["account.view"],
        keywords: ["ledger", "accounts", "journal", "trial balance", "period lock", "books"],
      },
      {
        href: "/expenses",
        label: "Expenses",
        icon: Banknote,
        anyOf: ["expense.view"],
        keywords: ["rent", "electricity", "bill", "salary", "advance", "recurring", "utilities"],
      },
      {
        href: "/accounting/journals",
        label: "Journal",
        icon: BookOpen,
        anyOf: ["account.view"],
        keywords: ["journal", "manual entry", "depreciation", "accrual", "reverse", "posting"],
      },
      {
        href: "/accounting/budgets",
        label: "Budgets",
        icon: Target,
        anyOf: ["budget.view"],
        keywords: ["budget", "plan", "variance", "against actual", "forecast"],
      },
      {
        href: "/accounting/cost-centres",
        label: "Cost centres",
        icon: Network,
        anyOf: ["cost_centre.manage", "account.view"],
        keywords: ["cost centre", "department", "departmental", "profit centre"],
      },
      {
        href: "/accounting/assets",
        label: "Fixed assets",
        icon: Armchair,
        anyOf: ["asset.view"],
        keywords: ["assets", "depreciation", "furniture", "equipment", "vehicle", "disposal"],
      },
      {
        href: "/accounting/loans",
        label: "Loans",
        icon: PiggyBank,
        anyOf: ["loan.view"],
        keywords: ["loan", "lease", "instalment", "emi", "interest", "bank loan"],
      },
      {
        href: "/accounting/owner",
        label: "Drawings and capital",
        icon: HandCoins,
        anyOf: ["account.view"],
        keywords: ["owner", "drawing", "capital", "equity", "personal"],
      },
      {
        href: "/vat",
        label: "VAT",
        icon: Calculator,
        anyOf: ["vat.view"],
        keywords: [
          "vat",
          "mushak",
          "9.1",
          "6.1",
          "6.2",
          "credit note",
          "debit note",
          "asn",
          "shipping notice",
          "dispatch",
          "register",
          "return",
        ],
      },
      {
        href: "/accounting/cheques",
        label: "Cheques",
        icon: ScrollText,
        anyOf: ["cash_account.view"],
        keywords: ["cheque", "check", "bounced", "cleared", "post-dated", "bank"],
      },
    ],
  },
  {
    label: "Administration",
    items: [
      {
        href: "/settings",
        label: "Settings",
        icon: Settings,
        anyOf: settingsPermissions,
        primary: true,
      },
    ],
  },
  {
    label: "You",
    items: [
      {
        href: "/account",
        label: "My account",
        icon: UserRound,
        primary: true,
        keywords: ["password", "pin", "sessions", "profile"],
      },
    ],
  },
];

export function isVisible(
  item: NavItem,
  canAny: (...permissions: Permission[]) => boolean,
): boolean {
  return !item.anyOf || item.anyOf.length === 0 || canAny(...item.anyOf);
}

export function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

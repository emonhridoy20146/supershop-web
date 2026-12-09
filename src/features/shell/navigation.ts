import type { Permission } from "@supershop/shared";
import {
  Armchair,
  Banknote,
  BarChart3,
  Bell,
  KeyRound,
  Webhook,
  Flag,
  Eye,
  BookOpen,
  Boxes,
  Building2,
  Calculator,
  CalendarCheck,
  CalendarDays,
  CalendarHeart,
  CalendarSync,
  ChefHat,
  ClipboardCheck,
  ClipboardList,
  Compass,
  CreditCard,
  FileDown,
  Gift,
  Globe,
  HandCoins,
  Handshake,
  IdCard,
  Inbox,
  Landmark,
  LayoutDashboard,
  LifeBuoy,
  Map,
  Megaphone,
  MessageSquareText,
  PhoneOff,
  MessagesSquare,
  MonitorCog,
  MonitorSmartphone,
  Network,
  Package,
  Percent,
  PiggyBank,
  ReceiptText,
  Scale,
  ScrollText,
  Send,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  SlidersHorizontal,
  Snowflake,
  Sparkles,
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
  Pill,
  ListChecks,
  LineChart,
  Lock,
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
    description: "Name, logo, contact details, registration numbers and VAT.",
  },
  {
    href: "/settings/rules",
    label: "Operating rules",
    icon: SlidersHorizontal,
    anyOf: ["settings.view"],
    description: "Cash rounding, returns, loyalty points, credit, purchasing and stock rules.",
  },
  {
    href: "/settings/statutory",
    label: "Statutory values",
    icon: Scale,
    anyOf: ["settings.view"],
    description:
      "VAT, VDS and TDS rates, thresholds, the return calendar and labour-law values by date.",
  },
  {
    href: "/settings/legal-entities",
    label: "Legal entities",
    icon: Landmark,
    anyOf: ["business.view"],
    description: "The companies your branches trade under, each with its own BIN and VAT return.",
  },
  {
    href: "/settings/branches",
    label: "Branches",
    icon: Store,
    anyOf: ["branch.view"],
    description: "Shops with their opening hours, VAT details and number series.",
  },
  {
    href: "/settings/regions",
    label: "Regions",
    icon: Map,
    anyOf: ["branch.view"],
    description: "Areas that group branches for prices, reports and access.",
  },
  {
    href: "/settings/terminals",
    label: "Terminals",
    icon: MonitorSmartphone,
    anyOf: ["terminal.view"],
    description: "POS counters and the devices registered to them.",
  },
  {
    href: "/settings/desktop-counters",
    label: "Desktop counters",
    icon: MonitorCog,
    anyOf: ["terminal.view"],
    description: "Offline desktop POS: sync health, unsent bills, registration codes and exports.",
  },
  {
    href: "/settings/users",
    label: "Users",
    icon: Users,
    anyOf: ["user.view"],
    description: "Staff accounts, their roles, branches, passwords and PINs.",
  },
  {
    href: "/settings/roles",
    label: "Roles and permissions",
    icon: ShieldCheck,
    anyOf: ["role.view"],
    description: "What each role may see and do across the system.",
  },
  {
    href: "/settings/sms",
    label: "SMS",
    icon: MessageSquareText,
    anyOf: ["sms.view"],
    description: "The monthly SMS budget, what each message says, and every SMS sent.",
  },
  {
    href: "/settings/sms/do-not-call",
    label: "Do-not-call list",
    icon: PhoneOff,
    anyOf: ["sms.view"],
    description: "Numbers that get no promotional SMS or WhatsApp message.",
  },
  {
    href: "/settings/messaging",
    label: "Messaging",
    icon: Send,
    anyOf: ["integration.manage"],
    description: "Which of SMS, e-mail, push and WhatsApp are set up, a test, WhatsApp templates.",
  },
  {
    href: "/settings/messages",
    label: "Message log",
    icon: MessagesSquare,
    anyOf: ["message.view"],
    description: "Every message sent on any channel, with its status and cost.",
  },
  {
    href: "/settings/api-keys",
    label: "API keys",
    icon: KeyRound,
    anyOf: ["api_key.manage"],
    description: "Keys that let another system use SuperShop with the rights you give it.",
  },
  {
    href: "/settings/webhooks",
    label: "Webhooks",
    icon: Webhook,
    anyOf: ["webhook.manage"],
    description: "Send sales, orders and stock events to another system as they happen.",
  },
  {
    href: "/settings/feature-flags",
    label: "Feature flags",
    icon: Flag,
    anyOf: ["feature_flag.manage"],
    description: "Turn features on or off for the business, or branch by branch.",
  },
  {
    href: "/settings/view-as",
    label: "View-as sessions",
    icon: Eye,
    anyOf: ["platform.impersonate"],
    description: "Every time support viewed the system as a user, and why.",
  },
  {
    href: "/settings/jobs",
    label: "Background jobs",
    icon: Timer,
    anyOf: ["job.view"],
    description: "Scheduled work the system does on its own, its run log and failed runs.",
  },
  {
    href: "/settings/system-health",
    label: "System health",
    icon: ListChecks,
    anyOf: ["system.health.view"],
    description: "Whether the API, database, jobs, backups and tills are working.",
  },
  {
    href: "/settings/data-export",
    label: "Data export",
    icon: FileDown,
    anyOf: ["data.export"],
    description: "Every master list — products, prices, customers, suppliers — as a file.",
  },
  {
    href: "/settings/audit",
    label: "Audit log",
    icon: ScrollText,
    anyOf: ["audit.view"],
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
      },
      {
        href: "/approvals",
        label: "Approvals",
        icon: Inbox,
        anyOf: ["notification.view", "approval.view"],
      },
      {
        href: "/tasks",
        label: "Tasks",
        icon: ListChecks,
        anyOf: ["task.view"],
      },
      {
        href: "/assistant",
        label: "Assistant",
        icon: Sparkles,
        anyOf: ["assistant.use"],
        description: "Ask the AI assistant; read and keep the SOP library it answers from.",
      },
      {
        href: "/notifications",
        label: "Notifications",
        icon: Bell,
        anyOf: ["notification.view"],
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
      },
      {
        href: "/inventory",
        label: "Inventory",
        icon: Boxes,
        anyOf: ["stock.view", "transfer.view", "serial.view"],
        primary: true,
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
      },
      {
        href: "/cold-chain",
        label: "Cold chain",
        icon: Snowflake,
        anyOf: ["cold_chain.view"],
      },
      {
        href: "/production",
        label: "Production",
        icon: ChefHat,
        anyOf: ["production.view"],
      },
      {
        href: "/pharmacy",
        label: "Pharmacy",
        icon: Pill,
        anyOf: ["pharmacy.view"],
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
      },
      {
        href: "/purchasing",
        label: "Purchases",
        icon: ClipboardList,
        anyOf: [
          "po.view",
          "grn.view",
          "supplier.edi.view",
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
          "allocation.manage",
          "farm.manage",
          "farm.collect",
          "farm.payout",
        ],
        primary: true,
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
      },
      {
        href: "/sales",
        label: "Sales",
        icon: ReceiptText,
        anyOf: ["sale.view"],
        primary: true,
      },
      {
        href: "/sync-review",
        label: "Sync review",
        icon: Flag,
        anyOf: ["sync.review"],
        description: "Differences offline counters raised, to check and resolve.",
      },
      {
        href: "/online-orders",
        label: "Online orders",
        icon: ShoppingBag,
        anyOf: ["order.view"],
      },
      {
        href: "/online-orders/schedules",
        label: "Scheduled orders",
        icon: CalendarSync,
        anyOf: ["order.view"],
      },
      {
        href: "/couriers",
        label: "Couriers",
        icon: Truck,
        anyOf: ["courier.view", "payment_gateway.reconcile"],
      },
      {
        href: "/customers",
        label: "Customers",
        icon: UserRound,
        anyOf: ["customer.view_details"],
        primary: true,
      },
      {
        href: "/service",
        label: "Customer service",
        icon: LifeBuoy,
        anyOf: ["ticket.view", "recall.manage", "consumer_case.view"],
      },
      {
        href: "/promotions",
        label: "Promotions",
        icon: TicketPercent,
        anyOf: ["promotion.view"],
        primary: true,
      },
      {
        href: "/marketing",
        label: "Marketing",
        icon: Megaphone,
        anyOf: [
          "campaign.view",
          "feedback.view",
          "referral.manage",
          "display.manage",
          "ad_booking.view",
        ],
      },
      {
        href: "/gift-cards",
        label: "Gift cards",
        icon: Gift,
        anyOf: ["gift_card.view"],
      },
      {
        href: "/credit",
        label: "Credit",
        icon: CreditCard,
        anyOf: ["credit.view"],
        primary: true,
      },
      {
        href: "/business-sales/customers",
        label: "Business sales",
        icon: Building2,
        anyOf: ["business_customer.view"],
      },
      {
        href: "/shifts",
        label: "Shifts",
        icon: Timer,
        anyOf: ["shift.view", "shift.operate"],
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
      },
      {
        href: "/analytics",
        label: "Analytics",
        icon: Compass,
        anyOf: ["analytics.view"],
        description: "Ask the reporting store a question and email the answer on a schedule.",
      },
      {
        href: "/analytics/forecasts",
        label: "Demand forecast",
        icon: LineChart,
        anyOf: ["forecast.view"],
        description: "Expected sales per product, planned events, ABC/XYZ classes and pairs.",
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
      },
      {
        href: "/payments/online",
        label: "Online payments",
        icon: Globe,
        anyOf: ["payment_gateway.view"],
      },
      {
        href: "/accounting/accounts",
        label: "Chart of accounts",
        icon: Landmark,
        anyOf: ["account.view"],
      },
      {
        href: "/expenses",
        label: "Expenses",
        icon: Banknote,
        anyOf: ["expense.view"],
      },
      {
        href: "/accounting/journals",
        label: "Journal",
        icon: BookOpen,
        anyOf: ["account.view"],
      },
      {
        href: "/accounting/budgets",
        label: "Budgets",
        icon: Target,
        anyOf: ["budget.view"],
      },
      {
        href: "/accounting/cost-centres",
        label: "Cost centres",
        icon: Network,
        anyOf: ["cost_centre.manage", "account.view"],
      },
      {
        href: "/accounting/assets",
        label: "Fixed assets",
        icon: Armchair,
        anyOf: ["asset.view"],
      },
      {
        href: "/accounting/loans",
        label: "Loans",
        icon: PiggyBank,
        anyOf: ["loan.view"],
      },
      {
        href: "/accounting/leases",
        label: "Leases",
        icon: Store,
        anyOf: ["asset.view"],
      },
      {
        href: "/accounting/withholding",
        label: "Withholding (VDS/TDS)",
        icon: Percent,
        anyOf: ["withholding.view"],
      },
      {
        href: "/accounting/advance-tax",
        label: "Advance tax",
        icon: Landmark,
        anyOf: ["withholding.view"],
      },
      {
        href: "/accounting/year-end",
        label: "Year-end closing",
        icon: CalendarCheck,
        anyOf: ["account.view"],
      },
      {
        href: "/accounting/exports",
        label: "Exports for auditors",
        icon: FileDown,
        anyOf: ["audit_export.run"],
      },
      {
        href: "/franchise",
        label: "Investor stores",
        icon: Handshake,
        anyOf: ["investor.view"],
      },
      {
        href: "/accounting/ad-bills",
        label: "Ad bills",
        icon: ReceiptText,
        anyOf: ["ad_booking.bill"],
      },
      {
        href: "/accounting/owner",
        label: "Drawings and capital",
        icon: HandCoins,
        anyOf: ["account.view"],
      },
      {
        href: "/vat",
        label: "VAT",
        icon: Calculator,
        anyOf: ["vat.view"],
      },
      {
        href: "/accounting/cheques",
        label: "Cheques",
        icon: ScrollText,
        anyOf: ["cash_account.view"],
      },
      {
        href: "/compliance",
        label: "Compliance",
        icon: ShieldCheck,
        anyOf: ["compliance.view"],
      },
      {
        href: "/compliance/legal-holds",
        label: "Legal holds",
        icon: Lock,
        anyOf: ["legal_hold.view"],
      },
      {
        href: "/compliance/privacy/requests",
        label: "Privacy",
        icon: ShieldCheck,
        anyOf: ["privacy.view"],
      },
      {
        href: "/compliance/privacy/breaches/new",
        label: "Report a data breach",
        icon: Flag,
        anyOf: ["breach.report"],
      },
    ],
  },
  {
    label: "People",
    items: [
      {
        href: "/hr/employees",
        label: "Employees",
        icon: IdCard,
        anyOf: ["employee.view"],
      },
      {
        href: "/hr/rosters",
        label: "Rosters",
        icon: CalendarDays,
        anyOf: ["roster.view"],
      },
      {
        href: "/hr/attendance",
        label: "Attendance",
        icon: ClipboardCheck,
        anyOf: ["attendance.view"],
      },
      {
        href: "/hr/leave",
        label: "Leave",
        icon: CalendarHeart,
        anyOf: ["leave.view"],
      },
      {
        href: "/hr/payroll",
        label: "Payroll",
        icon: Banknote,
        anyOf: ["payroll.view"],
      },
      {
        href: "/hr/commissions",
        label: "Commissions",
        icon: Percent,
        anyOf: ["commission.view"],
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

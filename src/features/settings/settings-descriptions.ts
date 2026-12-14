/**
 * One line on what each settings screen is for, shown on the settings index only. Kept out of
 * the shell's navigation so every back-office page does not download them (05 §11).
 */
export const SETTINGS_DESCRIPTIONS: Readonly<Record<string, string>> = {
  "/settings/business": "Name, logo, contact details, registration numbers and VAT.",
  "/settings/rules": "Cash rounding, returns, loyalty points, credit, purchasing and stock rules.",
  "/settings/statutory":
    "VAT, VDS and TDS rates, thresholds, the return calendar and labour-law values by date.",
  "/settings/legal-entities":
    "The companies your branches trade under, each with its own BIN and VAT return.",
  "/settings/branches": "Shops with their opening hours, VAT details and number series.",
  "/settings/regions": "Areas that group branches for prices, reports and access.",
  "/settings/terminals": "POS counters and the devices registered to them.",
  "/settings/desktop-counters":
    "Offline desktop POS: sync health, unsent bills, registration codes and exports.",
  "/settings/users": "Staff accounts, their roles, branches, passwords and PINs.",
  "/settings/roles": "What each role may see and do across the system.",
  "/settings/sms": "The monthly SMS budget, what each message says, and every SMS sent.",
  "/settings/sms/do-not-call": "Numbers that get no promotional SMS or WhatsApp message.",
  "/settings/messaging":
    "Which of SMS, e-mail, push and WhatsApp are set up, a test, WhatsApp templates.",
  "/settings/messages": "Every message sent on any channel, with its status and cost.",
  "/settings/api-keys": "Keys that let another system use SuperShop with the rights you give it.",
  "/settings/webhooks": "Send sales, orders and stock events to another system as they happen.",
  "/settings/feature-flags": "Turn features on or off for the business, or branch by branch.",
  "/settings/view-as": "Every time support viewed the system as a user, and why.",
  "/settings/jobs": "Scheduled work the system does on its own, its run log and failed runs.",
  "/settings/system-health": "Whether the API, database, jobs, backups and tills are working.",
  "/settings/data-export":
    "Every master list — products, prices, customers, suppliers — as a file.",
  "/settings/audit": "Who changed what and when, with a tamper check.",
};

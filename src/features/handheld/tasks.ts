import type { Permission } from "@supershop/shared";

/** One handheld task: a screen under `/m/` and who may use it (D-024, 05 §6 handheld). */
export interface HandheldTask {
  readonly href: string;
  readonly label: string;
  readonly description: string;
  /** Any one of these opens it. */
  readonly anyOf: readonly Permission[];
}

/**
 * The handheld screens that exist. More warehouse work joins
 * this list with its screens as the phase-6 warehouse API lands; no entry points to nothing.
 */
export const HANDHELD_TASKS: readonly HandheldTask[] = [
  {
    href: "/m/me",
    label: "Me",
    description: "Clock in and out, your leave and your payslips.",
    anyOf: ["hr.self"],
  },
  {
    href: "/m/delivery",
    label: "My deliveries",
    description: "Orders given to you: call, find the address, hand over, collect the cash.",
    anyOf: ["order.deliver"],
  },
  {
    href: "/m/field-sales",
    label: "Field sales",
    description: "Your beat for the day: take orders, collect payments, record each visit.",
    anyOf: ["field_sales.access"],
  },
  {
    href: "/m/putaway",
    label: "Put-away",
    description: "Shelve received goods: scan the product, scan the bin, confirm the count.",
    anyOf: ["putaway.perform"],
  },
  {
    href: "/m/pick",
    label: "Pick",
    description: "Walk the pick list: scan each bin and product, confirm the count, pack.",
    anyOf: ["pick.perform"],
  },
  {
    href: "/m/receive",
    label: "Receive",
    description: "Count a shipment in by scanning, mark damage, and receive it.",
    anyOf: ["shipment.receive"],
  },
  {
    href: "/m/farm",
    label: "Farm produce",
    description: "Weigh and grade a farmer's produce at today's benchmark price.",
    anyOf: ["farm.collect"],
  },
  {
    href: "/m/count",
    label: "Count",
    description: "Count the bins of an open cycle count, place by place, and send it.",
    anyOf: ["stock.count"],
  },
];

/** The tasks this user may open. */
export function tasksFor(can: (permission: Permission) => boolean): HandheldTask[] {
  return HANDHELD_TASKS.filter((task) => task.anyOf.some((permission) => can(permission)));
}

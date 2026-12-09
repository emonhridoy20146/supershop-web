import {
  DOC_REF_TYPES,
  formatBDT,
  formatPercentBp,
  paisa,
  parsePercentBp,
  uuidv7,
  WORKFLOW_DOC_TYPES,
  type ApprovalRequestDto,
  type ApprovalRequestStatus,
  type ApprovalRuleDto,
  type CreateApprovalRuleBody,
  type CreateTaskBody,
  type CreateTaskTemplateBody,
  type DelegationDto,
  type DocRefType,
  type Paisa,
  type TaskDto,
  type TaskPriority,
  type TaskRecurrence,
  type TaskStatus,
  type TaskTemplateDto,
  type WorkflowDocType,
} from "@supershop/shared";

type Tone = "neutral" | "info" | "success" | "warning" | "destructive" | "primary" | "outline";

// Approval rules (WFL-01…03) ---------------------------------------------------------------------

/** One approval level while it is typed. `key` keeps React rows stable as levels move. */
export interface LevelDraft {
  readonly key: string;
  readonly name: string;
  readonly roleIds: readonly string[];
  readonly users: readonly { readonly id: string; readonly name: string }[];
  /** Whole hours, as typed; blank = no escalation. */
  readonly escalateAfterHours: string;
  readonly escalateToRoleIds: readonly string[];
}

export interface RuleForm {
  readonly name: string;
  readonly docType: WorkflowDocType;
  readonly priority: string;
  readonly minAmount: Paisa | null;
  readonly maxAmount: Paisa | null;
  readonly branchIds: readonly string[];
  /** Percent, as typed ("5", "2.5"); blank = no condition. */
  readonly minVariance: string;
  readonly maxMargin: string;
  readonly levels: readonly LevelDraft[];
  readonly isActive: boolean;
}

/** The levels a rule may have (`MAX_APPROVAL_LEVELS` in shared). */
export const DEFAULT_RULE_PRIORITY = 100;
const PRIORITY_MAX = 1000;
const ESCALATE_MAX_HOURS = 720;
const DIGITS = "0123456789";
/** A whole number as typed, e.g. "24"; "", "2.5" and "-1" are not. */
const isWholeNumber = (text: string) =>
  text.length > 0 && [...text].every((char) => DIGITS.includes(char));

export function emptyLevel(index: number): LevelDraft {
  return {
    key: uuidv7(),
    name: `Level ${String(index + 1)}`,
    roleIds: [],
    users: [],
    escalateAfterHours: "",
    escalateToRoleIds: [],
  };
}

export function emptyRuleForm(docType: WorkflowDocType = "purchase_order"): RuleForm {
  return {
    name: "",
    docType,
    priority: String(DEFAULT_RULE_PRIORITY),
    minAmount: null,
    maxAmount: null,
    branchIds: [],
    minVariance: "",
    maxMargin: "",
    levels: [emptyLevel(0)],
    isActive: true,
  };
}

const percentText = (bp: number | null) => (bp === null ? "" : formatPercentBp(bp));

/** A saved rule back in the form; `userNames` names the people approvers (the DTO holds ids). */
export function ruleFormOf(
  rule: ApprovalRuleDto,
  userNames: ReadonlyMap<string, string> = new Map(),
): RuleForm {
  return {
    name: rule.name,
    docType: rule.docType,
    priority: String(rule.priority),
    minAmount:
      rule.conditions.minAmountPaisa === null ? null : paisa(rule.conditions.minAmountPaisa),
    maxAmount:
      rule.conditions.maxAmountPaisa === null ? null : paisa(rule.conditions.maxAmountPaisa),
    branchIds: rule.conditions.branchIds,
    minVariance: percentText(rule.conditions.minVarianceBp),
    maxMargin: percentText(rule.conditions.maxMarginBp),
    levels: rule.levels.map((level) => ({
      key: uuidv7(),
      name: level.name,
      roleIds: level.approverRoleIds,
      users: level.approverUserIds.map((id) => ({ id, name: userNames.get(id) ?? "A person" })),
      escalateAfterHours: level.escalateAfterHours === null ? "" : String(level.escalateAfterHours),
      escalateToRoleIds: level.escalateToRoleIds,
    })),
    isActive: rule.isActive,
  };
}

/** Percent text → basis points; null when blank, undefined when it does not read as a percent. */
function percentBp(text: string): number | null | undefined {
  if (text.trim() === "") return null;
  try {
    return parsePercentBp(text);
  } catch {
    return undefined;
  }
}

/** Problems with one level, keyed `levels.<n>.<field>` as the API names them. */
function levelProblems(level: LevelDraft, index: number): [string, string][] {
  const at = (field: string) => `levels.${String(index)}.${field}`;
  const hours = level.escalateAfterHours.trim();
  const hoursValue = Number(hours);
  const problems: [string, string][] = [];
  if (level.name.trim() === "") problems.push([at("name"), "Name this level"]);
  if (level.roleIds.length + level.users.length === 0)
    problems.push([at("approverRoleIds"), "Name at least one role or person who approves"]);
  if (hours !== "" && (!isWholeNumber(hours) || hoursValue < 1 || hoursValue > ESCALATE_MAX_HOURS))
    problems.push([
      at("escalateAfterHours"),
      `Enter whole hours from 1 to ${String(ESCALATE_MAX_HOURS)}`,
    ]);
  if ((hours === "") !== (level.escalateToRoleIds.length === 0))
    problems.push([
      at("escalateToRoleIds"),
      "Escalation needs both the hours and the roles it goes to",
    ]);
  return problems;
}

/** Problems with the rule form, keyed as the API keys its field errors. The API checks again. */
export function ruleProblems(form: RuleForm): Record<string, string> {
  const priority = form.priority.trim();
  const problems: [string, string][] = [];
  if (form.name.trim() === "") problems.push(["name", "Name the rule"]);
  if (!isWholeNumber(priority) || Number(priority) > PRIORITY_MAX)
    problems.push(["priority", `Enter a whole number from 0 to ${String(PRIORITY_MAX)}`]);
  if (form.minAmount !== null && form.maxAmount !== null && form.minAmount > form.maxAmount)
    problems.push(["conditions.maxAmountPaisa", "The lowest amount is above the highest"]);
  if (percentBp(form.minVariance) === undefined)
    problems.push(["conditions.minVarianceBp", "Enter a percentage from 0 to 100"]);
  if (percentBp(form.maxMargin) === undefined)
    problems.push(["conditions.maxMarginBp", "Enter a percentage from 0 to 100"]);
  if (form.levels.length === 0) problems.push(["levels", "Add at least one level"]);
  return Object.fromEntries([
    ...problems,
    ...form.levels.flatMap((level, index) => levelProblems(level, index)),
  ]);
}

/** The body of `POST /approvals/rules` (with `id`) or `PATCH /approvals/rules/:id` (without). */
export function ruleBody(form: RuleForm): Omit<CreateApprovalRuleBody, "id"> {
  const variance = form.docType === "stock_adjustment" ? percentBp(form.minVariance) : null;
  const margin = form.docType === "purchase_order" ? percentBp(form.maxMargin) : null;
  return {
    name: form.name.trim(),
    docType: form.docType,
    priority: Number(form.priority.trim()),
    conditions: {
      minAmountPaisa: form.minAmount,
      maxAmountPaisa: form.maxAmount,
      branchIds: [...form.branchIds],
      minVarianceBp: variance ?? null,
      maxMarginBp: margin ?? null,
    },
    levels: form.levels.map((level) => {
      const hours = level.escalateAfterHours.trim();
      return {
        name: level.name.trim(),
        approverRoleIds: [...level.roleIds],
        approverUserIds: level.users.map((user) => user.id),
        escalateAfterHours: hours === "" ? null : Number(hours),
        escalateToRoleIds: hours === "" ? [] : [...level.escalateToRoleIds],
      };
    }),
    isActive: form.isActive,
  };
}

/** Moves a level up (-1) or down (+1); out of range leaves the list as it is. */
export function moveLevel<T>(levels: readonly T[], index: number, by: -1 | 1): T[] {
  const target = index + by;
  const moving = levels[index];
  const other = levels[target];
  if (moving === undefined || other === undefined) return [...levels];
  return levels.map((level, at) => {
    if (at === index) return other;
    if (at === target) return moving;
    return level;
  });
}

/** "৳50,000.00 to ৳2,00,000.00 · DHK, CTG · variance 5% or more" — what makes the rule apply. */
export function conditionsText(
  rule: Pick<ApprovalRuleDto, "conditions" | "docType">,
  branchCode: (id: string) => string,
): string {
  const { minAmountPaisa: min, maxAmountPaisa: max, branchIds } = rule.conditions;
  const money = (value: number) => formatBDT(paisa(value));
  const parts: string[] = [];
  if (min !== null && max !== null) parts.push(`${money(min)} to ${money(max)}`);
  else if (min !== null) parts.push(`${money(min)} or more`);
  else if (max !== null) parts.push(`up to ${money(max)}`);
  if (branchIds.length > 0) parts.push(branchIds.map(branchCode).join(", "));
  if (rule.conditions.minVarianceBp !== null)
    parts.push(`variance ${formatPercentBp(rule.conditions.minVarianceBp)}% or more`);
  if (rule.conditions.maxMarginBp !== null)
    parts.push(`a line at ${formatPercentBp(rule.conditions.maxMarginBp)}% margin or less`);
  return parts.length === 0 ? "Every document" : parts.join(" · ");
}

// Approval requests ------------------------------------------------------------------------------

export const REQUEST_STATUS: Readonly<
  Record<ApprovalRequestStatus, { label: string; tone: Tone }>
> = {
  pending: { label: "Pending", tone: "warning" },
  approved: { label: "Approved", tone: "success" },
  rejected: { label: "Rejected", tone: "destructive" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

export const LEVEL_STATE: Readonly<
  Record<ApprovalRequestDto["levels"][number]["state"], { label: string; tone: Tone }>
> = {
  approved: { label: "Approved", tone: "success" },
  current: { label: "Waiting for a decision", tone: "warning" },
  waiting: { label: "Not reached yet", tone: "neutral" },
  rejected: { label: "Rejected", tone: "destructive" },
};

/** The back-office page of each document an approval rule governs. */
export const WORKFLOW_DOC_ROUTES: Readonly<Record<WorkflowDocType, string>> = {
  purchase_order: "/purchasing/orders",
  stock_adjustment: "/inventory/adjustments",
  requisition: "/purchasing/requisitions",
  payment_batch: "/purchasing/payment-batches",
};

export const workflowDocLink = (docType: WorkflowDocType, refId: string) =>
  `${WORKFLOW_DOC_ROUTES[docType]}/${refId}`;

/** "Level 2 of 3 · Finance" for a pending request; the outcome otherwise. */
export function progressText(
  request: Pick<ApprovalRequestDto, "status" | "currentLevel" | "levels">,
): string {
  const current = request.levels.find((level) => level.level === request.currentLevel);
  if (request.status !== "pending" || !current) return REQUEST_STATUS[request.status].label;
  return `Level ${String(current.level)} of ${String(request.levels.length)} · ${current.name}`;
}

export const isWorkflowDocType = (value: string): value is WorkflowDocType =>
  (WORKFLOW_DOC_TYPES as readonly string[]).includes(value);

// Delegations (WFL-04) -------------------------------------------------------------------------

export type DelegationState = "cancelled" | "upcoming" | "active" | "ended";

export const DELEGATION_STATE: Readonly<Record<DelegationState, { label: string; tone: Tone }>> = {
  active: { label: "In force", tone: "success" },
  upcoming: { label: "Starts later", tone: "info" },
  ended: { label: "Ended", tone: "neutral" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

/** Where a delegation stands on a business date (YYYY-MM-DD, Dhaka). */
export function delegationState(
  delegation: Pick<DelegationDto, "fromDate" | "toDate" | "cancelledAt">,
  today: string,
): DelegationState {
  if (delegation.cancelledAt) return "cancelled";
  if (today < delegation.fromDate) return "upcoming";
  if (today > delegation.toDate) return "ended";
  return "active";
}

// Tasks (WFL-05) ---------------------------------------------------------------------------------

export const TASK_STATUS: Readonly<Record<TaskStatus, { label: string; tone: Tone }>> = {
  open: { label: "Open", tone: "info" },
  in_progress: { label: "In progress", tone: "warning" },
  done: { label: "Done", tone: "success" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

export const TASK_PRIORITY: Readonly<Record<TaskPriority, { label: string; tone: Tone }>> = {
  low: { label: "Low", tone: "neutral" },
  normal: { label: "Normal", tone: "outline" },
  high: { label: "High", tone: "warning" },
  urgent: { label: "Urgent", tone: "destructive" },
};

const MS_PER_HOUR = 3_600_000;
/** Dhaka is six hours ahead of UTC all year (no daylight saving). */
const DHAKA_OFFSET_HOURS = 6;
const DHAKA_OFFSET_MS = DHAKA_OFFSET_HOURS * MS_PER_HOUR;
/** "YYYY-MM-DDTHH:MM", the value of a datetime-local input. */
const LOCAL_MINUTE_LENGTH = "YYYY-MM-DDTHH:MM".length;

/** A datetime-local value read as Dhaka time → ISO instant; blank or unreadable → null. */
export function dhakaInstant(local: string): string | null {
  if (local.trim() === "") return null;
  const at = Date.parse(`${local}:00Z`);
  return Number.isNaN(at) ? null : new Date(at - DHAKA_OFFSET_MS).toISOString();
}

/** An ISO instant as a datetime-local value in Dhaka time; null → "". */
export function dhakaLocal(instant: string | null): string {
  if (!instant) return "";
  return new Date(Date.parse(instant) + DHAKA_OFFSET_MS)
    .toISOString()
    .slice(0, LOCAL_MINUTE_LENGTH);
}

export interface ChecklistDraft {
  readonly key: string;
  readonly label: string;
  readonly required: boolean;
}

export const newChecklistItem = (label = ""): ChecklistDraft => ({
  key: uuidv7(),
  label,
  required: true,
});

/** The typed checklist without blank rows. */
export const checklistBody = (items: readonly ChecklistDraft[]) =>
  items
    .filter((item) => item.label.trim() !== "")
    .map((item) => ({ label: item.label.trim(), required: item.required }));

export interface TaskForm {
  readonly title: string;
  readonly description: string;
  readonly priority: TaskPriority;
  /** datetime-local, Dhaka time. */
  readonly dueAt: string;
  readonly assignee: "user" | "role" | "none";
  readonly user: { readonly id: string; readonly name: string } | null;
  readonly roleId: string;
  readonly checklist: readonly ChecklistDraft[];
}

export const emptyTaskForm = (): TaskForm => ({
  title: "",
  description: "",
  priority: "normal",
  dueAt: "",
  assignee: "role",
  user: null,
  roleId: "",
  checklist: [newChecklistItem()],
});

export function taskProblems(form: TaskForm): Record<string, string> {
  const problems: [string, string][] = [];
  if (form.title.trim() === "") problems.push(["title", "Say what needs doing"]);
  if (form.dueAt !== "" && dhakaInstant(form.dueAt) === null)
    problems.push(["dueAt", "Enter a date and time"]);
  if (form.assignee === "user" && !form.user)
    problems.push(["assignedToUserId", "Choose the person"]);
  if (form.assignee === "role" && form.roleId === "")
    problems.push(["assignedToRoleId", "Choose the role"]);
  return Object.fromEntries(problems);
}

export function taskBody(
  id: string,
  branchId: string,
  form: TaskForm,
  ref: { readonly type: DocRefType; readonly id: string } | null,
): CreateTaskBody {
  const description = form.description.trim();
  return {
    id,
    branchId,
    title: form.title.trim(),
    description: description === "" ? null : description,
    priority: form.priority,
    dueAt: dhakaInstant(form.dueAt),
    checklist: checklistBody(form.checklist),
    refType: ref?.type ?? null,
    refId: ref?.id ?? null,
    assignedToUserId: form.assignee === "user" ? (form.user?.id ?? null) : null,
    assignedToRoleId: form.assignee === "role" && form.roleId !== "" ? form.roleId : null,
  };
}

/** Who a task is with: a person, "Anyone who is Store manager", or nobody yet. */
export function assigneeText(task: Pick<TaskDto, "assignedTo" | "assignedRole">): string {
  if (task.assignedTo) return task.assignedTo.name;
  if (task.assignedRole) return `Any ${task.assignedRole.name}`;
  return "Not assigned";
}

/** The actions the task page offers, in the order shown. */
export function taskActions(
  task: Pick<TaskDto, "status" | "checklist">,
  canManage: boolean,
): ("start" | "complete" | "reopen" | "cancel")[] {
  const open = task.status === "open" || task.status === "in_progress";
  return [
    ...(task.status === "open" ? (["start"] as const) : []),
    ...(open ? (["complete"] as const) : []),
    ...(canManage && !open ? (["reopen"] as const) : []),
    ...(canManage && open ? (["cancel"] as const) : []),
  ];
}

/** Required checklist items not ticked yet (completing needs none). */
export const requiredOpen = (task: Pick<TaskDto, "checklist">) =>
  task.checklist.filter((item) => item.required && !item.done).length;

// Recurring checklists ---------------------------------------------------------------------------

export const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

export const RECURRENCE_LABELS: Readonly<Record<TaskRecurrence, string>> = {
  daily: "Every day",
  weekly: "Every week",
  monthly: "Every month",
};

/** "Every Saturday at 09:00", "Day 5 of every month at 18:30". */
export function scheduleText(
  template: Pick<TaskTemplateDto, "recurrence" | "weekday" | "monthDay" | "dueTime">,
): string {
  const at = `at ${template.dueTime}`;
  if (template.recurrence === "weekly")
    return `Every ${WEEKDAYS[template.weekday ?? 0] ?? "week"} ${at}`;
  if (template.recurrence === "monthly")
    return `Day ${String(template.monthDay ?? 1)} of every month ${at}`;
  return `Every day ${at}`;
}

export interface TemplateForm {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly priority: TaskPriority;
  readonly recurrence: TaskRecurrence;
  readonly weekday: string;
  readonly monthDay: string;
  readonly dueTime: string;
  readonly branchIds: readonly string[];
  readonly roleId: string;
  readonly isActive: boolean;
  readonly checklist: readonly ChecklistDraft[];
}

const DEFAULT_DUE_TIME = "10:00";
const MONTH_DAY_MAX = 28;
const HOURS_PER_DAY = 24;
const MINUTES_PER_HOUR = 60;
/** "HH:MM" on a 24-hour clock: "09:30" and "23:59" are; "9:30" and "24:00" are not. */
function isTimeOfDay(text: string): boolean {
  const [hours = "", minutes = "", ...rest] = text.split(":");
  return (
    rest.length === 0 &&
    hours.length === 2 &&
    minutes.length === 2 &&
    isWholeNumber(hours) &&
    isWholeNumber(minutes) &&
    Number(hours) < HOURS_PER_DAY &&
    Number(minutes) < MINUTES_PER_HOUR
  );
}

export const emptyTemplateForm = (): TemplateForm => ({
  name: "",
  title: "",
  description: "",
  priority: "normal",
  recurrence: "daily",
  weekday: "",
  monthDay: "",
  dueTime: DEFAULT_DUE_TIME,
  branchIds: [],
  roleId: "",
  isActive: true,
  checklist: [newChecklistItem()],
});

export function templateFormOf(template: TaskTemplateDto): TemplateForm {
  return {
    name: template.name,
    title: template.title,
    description: template.description ?? "",
    priority: template.priority,
    recurrence: template.recurrence,
    weekday: template.weekday === null ? "" : String(template.weekday),
    monthDay: template.monthDay === null ? "" : String(template.monthDay),
    dueTime: template.dueTime,
    branchIds: template.branches.map((branch) => branch.id),
    roleId: template.assignedRole?.id ?? "",
    isActive: template.isActive,
    checklist: template.checklist.map((item) => ({
      ...newChecklistItem(item.label),
      required: item.required,
    })),
  };
}

export function templateProblems(form: TemplateForm): Record<string, string> {
  const day = Number(form.monthDay);
  const problems: [string, string][] = [];
  if (form.name.trim() === "") problems.push(["name", "Name the checklist"]);
  if (form.title.trim() === "") problems.push(["title", "Give the task a title"]);
  if (checklistBody(form.checklist).length === 0)
    problems.push(["checklist", "Add at least one item"]);
  if (form.recurrence === "weekly" && form.weekday === "")
    problems.push(["weekday", "Choose the weekday"]);
  if (
    form.recurrence === "monthly" &&
    (!isWholeNumber(form.monthDay) || day < 1 || day > MONTH_DAY_MAX)
  )
    problems.push(["monthDay", `Enter a day from 1 to ${String(MONTH_DAY_MAX)}`]);
  if (!isTimeOfDay(form.dueTime)) problems.push(["dueTime", "Enter a time such as 09:30"]);
  return Object.fromEntries(problems);
}

export function templateBody(form: TemplateForm): Omit<CreateTaskTemplateBody, "id"> {
  const description = form.description.trim();
  return {
    name: form.name.trim(),
    title: form.title.trim(),
    description: description === "" ? null : description,
    priority: form.priority,
    checklist: checklistBody(form.checklist),
    recurrence: form.recurrence,
    weekday: form.recurrence === "weekly" ? Number(form.weekday) : null,
    monthDay: form.recurrence === "monthly" ? Number(form.monthDay) : null,
    dueTime: form.dueTime,
    branchIds: [...form.branchIds],
    assignedToRoleId: form.roleId === "" ? null : form.roleId,
    isActive: form.isActive,
  };
}

// Documents, comments and activity (WFL-06) ---------------------------------------------------------

/** Audit `entityType`s whose document type is spelt differently in `DOC_REF_TYPES`. */
const ENTITY_DOC_TYPES: Readonly<Record<string, DocRefType>> = { order: "online_order" };

/** The commentable document an audit entity type is, or null when it carries no comments. */
export function docRefTypeOf(entityType: string): DocRefType | null {
  const mapped = ENTITY_DOC_TYPES[entityType] ?? entityType;
  return (DOC_REF_TYPES as readonly string[]).includes(mapped) ? (mapped as DocRefType) : null;
}

/** The back-office page of each commentable document. */
export const DOC_REF_ROUTES: Readonly<Record<DocRefType, string>> = {
  purchase_order: "/purchasing/orders",
  goods_receipt: "/purchasing/receipts",
  purchase_return: "/purchasing/returns",
  requisition: "/purchasing/requisitions",
  rfq: "/purchasing/rfqs",
  supplier_claim: "/purchasing/claims",
  debit_note: "/purchasing/debit-notes",
  adjustment: "/inventory/adjustments",
  transfer: "/inventory/transfers",
  stock_count: "/inventory/counts",
  destruction: "/inventory/destructions",
  repack: "/inventory/repacks",
  production_order: "/production/orders",
  pick_list: "/warehouse/picking",
  shipment: "/warehouse/shipments",
  sale: "/sales",
  sale_return: "/sales/returns",
  online_order: "/online-orders",
  // 7.11 (B2B-03…05): the back-office pages of business sales; /b2b is the buyers' portal.
  quote: "/business-sales/quotes",
  sales_order: "/business-sales/orders",
  challan: "/business-sales/challans",
  supplier_payment: "/purchasing/payments",
  payment_batch: "/purchasing/payment-batches",
  expense: "/expenses",
  journal_entry: "/accounting/journals",
  consignment_settlement: "/purchasing/consignment/settlements",
  payroll_run: "/hr/payroll",
  customer: "/customers",
  supplier: "/suppliers",
  product: "/products",
  task: "/tasks",
  // INT-17 (D-227): a floor task raised from a shelf camera links to the picture it came from.
  shelf_capture: "/inventory/shelf-cameras/pictures",
};

export const docLink = (refType: DocRefType, refId: string) =>
  `${DOC_REF_ROUTES[refType]}/${refId}`;

/** A mention typed as "@name" in the comment box; the comment keeps the ids it chose. */
export interface Mention {
  readonly id: string;
  readonly name: string;
}

/** Mentions whose "@name" is still in the text (one deleted from the text is dropped). */
export const mentionsInText = (text: string, mentions: readonly Mention[]) =>
  mentions.filter(
    (mention, index) =>
      text.includes(`@${mention.name}`) &&
      mentions.findIndex((other) => other.id === mention.id) === index,
  );

/**
 * After a document's own Approve (D-164): an approval rule with more levels returns the document
 * unchanged, still in `waitingStatus` — the approval was recorded, not given in full.
 */
export function stillAwaiting(result: unknown, waitingStatus: string): boolean {
  return (
    typeof result === "object" &&
    result !== null &&
    "status" in result &&
    result.status === waitingStatus
  );
}

/**
 * The roles of an approval level by name; roles the viewer cannot read (no access to roles) are
 * counted instead, e.g. "Store manager and 2 other roles".
 */
export function rolesText(ids: readonly string[], names: ReadonlyMap<string, string>): string[] {
  const known = ids.flatMap((id) => {
    const name = names.get(id);
    return name === undefined ? [] : [name];
  });
  const unknown = ids.length - known.length;
  if (unknown === 0) return known;
  const other = known.length > 0 ? " other" : "";
  return [...known, `${String(unknown)}${other} ${unknown === 1 ? "role" : "roles"}`];
}

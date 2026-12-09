import { type DueReminderSentDto, formatBDT, paisa } from "@supershop/shared";
import { formatDate, formatPhone } from "@/lib/format";

/** CRD-08 (D-228): how a manual due reminder went, for the toast staff see. */
export interface DueReminderOutcome {
  /** `sent` when the SMS left (or is queued); `warning` when it failed or was skipped. */
  readonly tone: "sent" | "warning";
  readonly text: string;
}

/** SMS states that mean the message did not go. */
const NOT_SENT: ReadonlySet<string> = new Set(["failed", "skipped"]);

/**
 * "Reminder sent to 01711-111111: ৳1,200.00 overdue since 2 Dec 2026 (balance ৳3,400.00)", or a
 * warning that the SMS failed or was skipped (the SMS log says why — e.g. consent withdrawn).
 */
export function dueReminderOutcome(sent: DueReminderSentDto): DueReminderOutcome {
  const due = `${formatBDT(paisa(sent.amountPaisa))} ${sent.overdue ? "overdue since" : "due on"} ${formatDate(sent.dueDate)} (balance ${formatBDT(paisa(sent.balancePaisa))})`;
  const to = formatPhone(sent.sms.to);
  if (NOT_SENT.has(sent.sms.status))
    return {
      tone: "warning",
      text: `The reminder to ${to} was ${sent.sms.status === "failed" ? "not delivered to the SMS gateway" : "not sent"}; the SMS log shows why. ${due}`,
    };
  return { tone: "sent", text: `Reminder sent to ${to}: ${due}` };
}

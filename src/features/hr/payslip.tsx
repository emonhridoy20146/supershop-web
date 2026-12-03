import { paisa, type PayslipDto } from "@supershop/shared";
import { Money } from "@/components/money";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";
import { hoursText } from "./roster-model";
import {
  PAY_METHOD_LABELS,
  payslipSections,
  periodLabel,
  type PayslipSection,
} from "./payroll-model";

function Section({ section, print }: { section: PayslipSection; print: boolean }) {
  return (
    <table className="w-full text-sm">
      <caption className={cn("pb-1 text-left font-semibold", print && "text-ink")}>
        {section.title}
      </caption>
      <tbody>
        {section.lines.length === 0 ? (
          <tr>
            <td className="py-0.5 text-muted-foreground">None</td>
            <td />
          </tr>
        ) : (
          section.lines.map((line) => (
            <tr key={line.key}>
              <td className="py-0.5 pr-3">{line.label}</td>
              <td className="py-0.5 text-right tabular-nums">
                <Money value={line.amountPaisa} className="text-inherit" />
              </td>
            </tr>
          ))
        )}
        <tr className={cn("border-t font-medium", print && "border-ink")}>
          <th scope="row" className="py-1 text-left font-medium">
            Total {section.title.toLowerCase()}
          </th>
          <td className="py-1 text-right tabular-nums">
            <Money value={section.totalPaisa} className="text-inherit" />
          </td>
        </tr>
      </tbody>
    </table>
  );
}

/**
 * HRM-07: a payslip — who, the month, days worked and absent, overtime, earnings and
 * deductions, and the net paid and how. The same layout on screen and on paper.
 */
export function PayslipView({
  payslip,
  businessName,
  print = false,
}: {
  payslip: PayslipDto;
  businessName: string;
  print?: boolean;
}) {
  const slip = payslipSections(payslip.lines);
  return (
    <article
      aria-label={`Payslip ${periodLabel(payslip.period)}, ${payslip.employee.name}`}
      className={cn(
        "flex flex-col gap-4",
        print ? "bg-paper text-[10pt] text-ink" : "rounded-lg border bg-card p-4",
      )}
    >
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col">
          <span className="font-semibold">{businessName}</span>
          <span className="text-sm text-muted-foreground">
            {payslip.branch.code} · {payslip.branch.name}
          </span>
        </div>
        <div className="flex flex-col sm:text-right">
          <span className="font-semibold">Payslip</span>
          <span className="text-sm">{periodLabel(payslip.period)}</span>
        </div>
      </header>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-muted-foreground">Employee</dt>
          <dd className="font-medium">{payslip.employee.name}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Code</dt>
          <dd className="font-mono">{payslip.employee.code}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Designation</dt>
          <dd>{payslip.employee.designation ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Days worked</dt>
          <dd>
            {payslip.workedDays}
            {payslip.absentDays > 0 ? ` · ${payslip.absentDays} absent` : ""}
            {payslip.overtimeMinutes > 0 ? ` · ${hoursText(payslip.overtimeMinutes)} overtime` : ""}
          </dd>
        </div>
      </dl>
      <div className="grid gap-4 sm:grid-cols-2">
        <Section section={slip.earnings} print={print} />
        <Section section={slip.deductions} print={print} />
      </div>
      <div
        className={cn(
          "flex flex-wrap items-baseline justify-between gap-2 rounded-md p-3",
          print ? "border border-ink" : "bg-muted",
        )}
      >
        <span className="font-semibold">Net pay</span>
        <Money value={paisa(slip.netPaisa)} className="text-lg font-semibold text-inherit" />
      </div>
      <p className="text-sm text-muted-foreground">
        {PAY_METHOD_LABELS[payslip.paymentMethod]}
        {payslip.paidAt
          ? ` · paid ${formatDate(payslip.paidAt)}${payslip.paymentRef ? ` · ${payslip.paymentRef}` : ""}`
          : " · not paid yet"}
      </p>
    </article>
  );
}

"use client";

import { TICKET_PRIORITY_LABELS, type TicketSla } from "@supershop/shared";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import {
  PRIORITIES_SHOWN,
  readSlaTexts,
  SLA_CLOCK_LABELS,
  SLA_CLOCKS,
  slaTexts,
  type SlaClockKey,
} from "./ticket-sla-model";

/** SVC-02: hours to the first reply and to resolution, per ticket priority. */
export function TicketSlaEditor({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: TicketSla;
  onChange: (value: TicketSla) => void;
  disabled?: boolean;
}) {
  const [texts, setTexts] = useState(() => slaTexts(value));
  const type = (clock: SlaClockKey, priority: string, text: string) => {
    const next = { ...texts, [clock]: { ...texts[clock], [priority]: text } };
    setTexts(next);
    onChange(readSlaTexts(next));
  };
  return (
    <table id={id} className="w-full text-sm">
      <thead>
        <tr className="text-left text-xs text-muted-foreground">
          <th scope="col" className="py-1 pr-2 font-medium">
            Priority
          </th>
          {SLA_CLOCKS.map((clock) => (
            <th key={clock} scope="col" className="py-1 pr-2 font-medium">
              {SLA_CLOCK_LABELS[clock]}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {PRIORITIES_SHOWN.map((priority) => (
          <tr key={priority}>
            <th scope="row" className="py-1 pr-2 text-left font-normal">
              {TICKET_PRIORITY_LABELS[priority]}
            </th>
            {SLA_CLOCKS.map((clock) => (
              <td key={clock} className="py-1 pr-2">
                <Input
                  inputMode="numeric"
                  aria-label={`${TICKET_PRIORITY_LABELS[priority]}: ${SLA_CLOCK_LABELS[clock]}`}
                  value={texts[clock][priority] ?? ""}
                  disabled={disabled}
                  onChange={(event) => type(clock, priority, event.target.value)}
                />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

import {
  BEAT_WEEKDAY_LABELS,
  BEAT_WEEKDAYS,
  type BeatDto,
  type BeatWeekday,
  type BusinessCustomerDto,
} from "@supershop/shared";

/** A shop on the beat, in visiting order. */
export interface BeatStop {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly legalName: string | null;
}

export interface BeatForm {
  readonly name: string;
  readonly branchId: string;
  readonly salesRep: { readonly id: string; readonly name: string } | null;
  readonly weekdays: readonly BeatWeekday[];
  readonly stops: readonly BeatStop[];
}

export function emptyBeat(branchId: string): BeatForm {
  return { name: "", branchId, salesRep: null, weekdays: [], stops: [] };
}

export function beatForm(beat: BeatDto): BeatForm {
  return {
    name: beat.name,
    branchId: beat.branch.id,
    salesRep: beat.salesRep,
    weekdays: beat.weekdays,
    stops: [...beat.customers]
      .sort((a, b) => a.position - b.position)
      .map((stop) => ({
        id: stop.id,
        code: stop.code,
        name: stop.name,
        legalName: stop.legalName,
      })),
  };
}

/** Adds a company at the end of the route; one already on it stays where it is. */
export function addStop(stops: readonly BeatStop[], company: BusinessCustomerDto): BeatStop[] {
  if (stops.some((stop) => stop.id === company.id)) return [...stops];
  return [
    ...stops,
    {
      id: company.id,
      code: company.customer.code,
      name: company.customer.name,
      legalName: company.legalName,
    },
  ];
}

/** Moves a stop one place earlier (-1) or later (+1) in the route; the ends stay put. */
export function moveStop(stops: readonly BeatStop[], index: number, step: -1 | 1): BeatStop[] {
  const target = index + step;
  const moving = stops[index];
  const other = stops[target];
  if (!moving || !other) return [...stops];
  return stops.map((stop, at) => {
    if (at === index) return other;
    if (at === target) return moving;
    return stop;
  });
}

/** Ticks or unticks a day, keeping the week in order (Saturday first). */
export function toggleWeekday(
  days: readonly BeatWeekday[],
  day: BeatWeekday,
  on: boolean,
): BeatWeekday[] {
  return BEAT_WEEKDAYS.filter((entry) => (entry === day ? on : days.includes(entry)));
}

export function weekdaysText(days: readonly BeatWeekday[]): string {
  if (days.length === BEAT_WEEKDAYS.length) return "Every day";
  return BEAT_WEEKDAYS.filter((day) => days.includes(day))
    .map((day) => BEAT_WEEKDAY_LABELS[day])
    .join(", ");
}

export function beatProblems(form: BeatForm): Record<string, string> {
  return {
    ...(form.name.trim() ? {} : { name: "Name the beat" }),
    ...(form.branchId ? {} : { branchId: "Choose the branch" }),
    ...(form.salesRep ? {} : { salesRepId: "Choose the sales rep who walks it" }),
    ...(form.weekdays.length > 0 ? {} : { weekdays: "Tick at least one day" }),
  };
}

/** The beat as the API takes it (without its id); customers in visiting order. */
export function beatBody(form: BeatForm) {
  return {
    name: form.name.trim(),
    branchId: form.branchId,
    salesRepId: form.salesRep?.id ?? "",
    weekdays: [...form.weekdays],
    customerIds: form.stops.map((stop) => stop.id),
  };
}

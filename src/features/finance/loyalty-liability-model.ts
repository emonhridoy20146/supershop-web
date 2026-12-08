import { addPaisa, paisa, type LoyaltyLiabilityRunDto } from "@supershop/shared";

/**
 * FIN-15 (D-205): the IFRS 15 loyalty points liability. The server measures each day and books
 * the journal; these helpers only arrange what it returned for the report and the run form.
 */

type Result = LoyaltyLiabilityRunDto["result"];
type Movements = LoyaltyLiabilityRunDto["movements"];

/** Each part of a day's journal: what it is, which way it books, from the run's result. */
export const BOOKINGS: readonly {
  readonly key: keyof Result;
  readonly label: string;
  readonly entry: string;
}[] = [
  {
    key: "openingRecognisedPaisa",
    label: "Points outstanding at the first run",
    entry: "Dr loyalty expense · Cr loyalty liability",
  },
  {
    key: "deferredPaisa",
    label: "Revenue deferred for points earned with sales",
    entry: "Dr sales · Cr loyalty liability",
  },
  {
    key: "grantedPaisa",
    label: "Free points (referrals, added by hand)",
    entry: "Dr loyalty expense · Cr loyalty liability",
  },
  {
    key: "changePaisa",
    label: "Change kept as points",
    entry: "Dr sales · Cr loyalty liability",
  },
  {
    key: "releasedPaisa",
    label: "Revenue recognised on redemption",
    entry: "Dr loyalty liability · Cr sales",
  },
  {
    key: "reversedPaisa",
    label: "Deferral undone for points taken back by returns",
    entry: "Dr loyalty liability · Cr sales",
  },
  {
    key: "breakagePaisa",
    label: "Breakage (points expired or none left)",
    entry: "Dr loyalty liability · Cr loyalty breakage",
  },
  {
    key: "removedPaisa",
    label: "Points taken off by hand",
    entry: "Dr loyalty liability · Cr loyalty expense",
  },
  {
    key: "reclassifiedPaisa",
    label: "Points paid at face value moved to sales",
    entry: "Dr sales · Cr loyalty expense",
  },
];

export const MOVEMENT_LABELS: Readonly<Record<keyof Movements, string>> = {
  earnedWithSales: "Earned with sales",
  granted: "Given free",
  changeIn: "Change kept as points",
  changeOut: "Change points taken back",
  redeemed: "Redeemed",
  restored: "Given back on returns",
  reversed: "Taken back by returns",
  expired: "Expired",
  removed: "Taken off by hand",
};

const MOVEMENT_KEYS: readonly (keyof Movements)[] = [
  "earnedWithSales",
  "granted",
  "changeIn",
  "changeOut",
  "redeemed",
  "restored",
  "reversed",
  "expired",
  "removed",
];

/** The non-zero parts of a day's (or a period's) journal, in the order above. */
export function bookingLines(result: Result) {
  return BOOKINGS.filter((booking) => result[booking.key] !== 0).map((booking) => ({
    ...booking,
    amountPaisa: paisa(result[booking.key]),
  }));
}

/** The non-zero point movements of a day or a period. */
export function movementLines(movements: Movements) {
  return MOVEMENT_KEYS.filter((key) => movements[key] !== 0).map((key) => ({
    key,
    label: MOVEMENT_LABELS[key],
    points: movements[key],
  }));
}

/** What the runs in view add up to: each booking and each movement summed. */
export function periodTotals(runs: readonly LoyaltyLiabilityRunDto[]): {
  result: Result;
  movements: Movements;
} {
  const money = (key: keyof Result): number =>
    addPaisa(paisa(0), ...runs.map((run) => paisa(run.result[key])));
  const points = (key: keyof Movements): number =>
    runs.reduce((total, run) => total + run.movements[key], 0);
  return {
    result: {
      openingRecognisedPaisa: money("openingRecognisedPaisa"),
      deferredPaisa: money("deferredPaisa"),
      grantedPaisa: money("grantedPaisa"),
      changePaisa: money("changePaisa"),
      releasedPaisa: money("releasedPaisa"),
      reversedPaisa: money("reversedPaisa"),
      breakagePaisa: money("breakagePaisa"),
      removedPaisa: money("removedPaisa"),
      reclassifiedPaisa: money("reclassifiedPaisa"),
    },
    movements: {
      earnedWithSales: points("earnedWithSales"),
      granted: points("granted"),
      changeIn: points("changeIn"),
      changeOut: points("changeOut"),
      redeemed: points("redeemed"),
      restored: points("restored"),
      reversed: points("reversed"),
      expired: points("expired"),
      removed: points("removed"),
    },
  };
}

/** The liability's change over a day: what was added less what was released. */
export const dayChange = (
  run: Pick<LoyaltyLiabilityRunDto, "openingLiabilityPaisa" | "closingLiabilityPaisa">,
): number => run.closingLiabilityPaisa - run.openingLiabilityPaisa;

/** Why a catch-up run to `through` cannot be asked for, or null: only days that are over. */
export function runProblem(through: string, today: string): string | null {
  if (through === "") return null;
  if (through >= today) return "Only a day that is over can be measured";
  return null;
}

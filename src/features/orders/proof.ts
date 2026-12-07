/**
 * ONL-15 (D-172): proof that our rider handed the order over — the code the customer got by SMS,
 * or a photo of the handover. Pure; the deliver dialog and the rider's screen use these.
 */
import type { FileDto, GeoPoint, OrderDto } from "@supershop/shared";
import { ApiError } from "@/lib/api";

/**
 * A door code as the customer reads it out: "4821" and "482193" match, "48a1" and "482" do not.
 * https://regex101.com/?regex=%5E%5Cd%7B4%2C6%7D%24
 */
const DOOR_CODE = /^\d{4,6}$/;

export interface ProofInput {
  readonly otp: string;
  readonly photo: FileDto | null;
  readonly location: GeoPoint | null;
}

export const emptyProof: ProofInput = { otp: "", photo: null, location: null };

/** Only our own home deliveries are proven at the door; pickup and courier are not. */
export const needsDoorProof = (order: Pick<OrderDto, "fulfilment">): boolean =>
  order.fulfilment === "delivery";

/** What is wrong with the typed code, if anything (an empty code is fine: a photo may do). */
export function proofProblem(input: ProofInput): string | null {
  const otp = input.otp.trim();
  if (otp !== "" && !DOOR_CODE.test(otp)) return "The code is 4 to 6 digits";
  return null;
}

/** The proof part of the deliver body: the code wins when both are given. */
export function proofBody(input: ProofInput): {
  otp?: string;
  proofFileId?: string;
  location?: GeoPoint;
} {
  const otp = input.otp.trim();
  const location = input.location ? { location: input.location } : {};
  if (otp !== "") return { otp, ...location };
  if (input.photo) return { proofFileId: input.photo.id, ...location };
  return location;
}

/** How many wrong codes are still allowed, when the API refused one. */
export function codeAttemptsLeft(error: unknown): number | null {
  if (!(error instanceof ApiError) || error.rule !== "DELIVERY_CODE_INVALID") return null;
  const details = error.details;
  return typeof details === "object" &&
    details !== null &&
    "attemptsLeft" in details &&
    typeof details.attemptsLeft === "number"
    ? details.attemptsLeft
    : null;
}

/** The API wants proof the dialog did not send (the branch's rule). */
export const proofRequired = (error: unknown): boolean =>
  error instanceof ApiError && error.rule === "DELIVERY_PROOF_REQUIRED";

const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;

/** "just now", "4 min ago", "2 h ago": how fresh the rider's position is. */
export function seenAgo(at: string, now: Date = new Date()): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - new Date(at).getTime()) / MS_PER_MINUTE));
  if (minutes < 1) return "just now";
  if (minutes < MINUTES_PER_HOUR) return `${minutes} min ago`;
  return `${Math.floor(minutes / MINUTES_PER_HOUR)} h ago`;
}

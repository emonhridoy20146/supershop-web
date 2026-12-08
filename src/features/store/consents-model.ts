import {
  CONSENT_PURPOSE_LABELS,
  CONSENT_PURPOSES,
  MESSAGE_CHANNEL_LABELS,
  MESSAGE_CHANNELS,
  type ConsentPurpose,
  type ConsentStateDto,
  type MessageChannel,
} from "@supershop/shared";
import { guardianNeeded } from "@supershop/pos-ui";

/**
 * CUS-08 (D-197): the customer's own consent choices in their online account. Messages are
 * chosen channel by channel; recommendations and loyalty are one choice for every channel.
 */

/** Purposes chosen per channel; the rest are one switch for every channel. */
const PER_CHANNEL: readonly ConsentPurpose[] = ["fulfilment", "marketing"];

export const PURPOSE_HELP: Readonly<Record<ConsentPurpose, string>> = {
  fulfilment: "Order confirmations, delivery updates and receipts.",
  marketing: "Offers, discounts and news about the shop.",
  profiling: "Suggestions picked from what you buy.",
  loyalty: "Earn points on your purchases and spend them later.",
};

export interface OwnSwitch {
  /** Null: the switch covers every channel. */
  readonly channel: MessageChannel | null;
  readonly label: string;
  readonly on: boolean;
}

export interface OwnChoice {
  readonly purpose: ConsentPurpose;
  readonly label: string;
  readonly help: string;
  readonly switches: readonly OwnSwitch[];
}

const allowedOn = (
  states: readonly ConsentStateDto[],
  purpose: ConsentPurpose,
  channel: MessageChannel,
): boolean =>
  states.find((state) => state.purpose === purpose && state.channel === channel)?.allowed ?? false;

/** Each purpose with its switches; an every-channel switch is on only when every channel is. */
export function ownChoices(states: readonly ConsentStateDto[]): OwnChoice[] {
  return CONSENT_PURPOSES.map((purpose) => ({
    purpose,
    label: CONSENT_PURPOSE_LABELS[purpose],
    help: PURPOSE_HELP[purpose],
    switches: PER_CHANNEL.includes(purpose)
      ? MESSAGE_CHANNELS.map((channel) => ({
          channel,
          label: MESSAGE_CHANNEL_LABELS[channel],
          on: allowedOn(states, purpose, channel),
        }))
      : [
          {
            channel: null,
            label: CONSENT_PURPOSE_LABELS[purpose],
            on: MESSAGE_CHANNELS.every((channel) => allowedOn(states, purpose, channel)),
          },
        ],
  }));
}

/** The request for `POST /store/consents`. */
export function ownConsentBody(
  id: string,
  purpose: ConsentPurpose,
  channel: MessageChannel | null,
  on: boolean,
) {
  return { id, purpose, channel, action: on ? "grant" : "withdraw", source: "online" } as const;
}

/** Why a minor cannot turn this on themselves, or null. */
export function minorBlock(minor: boolean, purpose: ConsentPurpose, on: boolean): string | null {
  return guardianNeeded(minor, on ? "grant" : "withdraw", purpose)
    ? "A parent or guardian must agree to this at the shop"
    : null;
}

/** "Offers and campaigns on SMS: on", for the toast after a change. */
export function switchText(purpose: ConsentPurpose, item: OwnSwitch, on: boolean): string {
  const where = item.channel ? ` on ${item.label}` : "";
  return `${CONSENT_PURPOSE_LABELS[purpose]}${where}: ${on ? "on" : "off"}`;
}

/** The purposes "Stop everything optional" withdraws: all but order and delivery messages. */
export const OPTIONAL_PURPOSES: readonly ConsentPurpose[] = CONSENT_PURPOSES.filter(
  (purpose) => purpose !== "fulfilment",
);

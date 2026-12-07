"use client";

import {
  COURIER_BOOKING_STATUS_LABELS,
  COURIER_REMITTANCE_STATUS_LABELS,
  REMITTANCE_LINE_MATCH_LABELS,
  type CourierBookingStatus,
  type CourierRemittanceStatus,
  type RemittanceLineMatch,
} from "@supershop/shared";
import { Badge } from "@/components/ui/badge";
import { BOOKING_STATUS_TONES, REMITTANCE_MATCH_TONES, REMITTANCE_STATUS_TONES } from "./model";

export function BookingStatus({ status }: { status: CourierBookingStatus }) {
  return <Badge tone={BOOKING_STATUS_TONES[status]}>{COURIER_BOOKING_STATUS_LABELS[status]}</Badge>;
}

export function RemittanceStatus({ status }: { status: CourierRemittanceStatus }) {
  return (
    <Badge tone={REMITTANCE_STATUS_TONES[status]}>{COURIER_REMITTANCE_STATUS_LABELS[status]}</Badge>
  );
}

export function RemittanceMatch({ match }: { match: RemittanceLineMatch }) {
  return <Badge tone={REMITTANCE_MATCH_TONES[match]}>{REMITTANCE_LINE_MATCH_LABELS[match]}</Badge>;
}

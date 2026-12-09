"use client";

import dynamic from "next/dynamic";
import type { PrefillLine } from "@/features/whatsapp/model";
import { PhoneOrderNew } from "./phone-order";

// Keying an order from a WhatsApp chat is the rarer start; its code loads only then (05 §11).
const WhatsappOrderNew = dynamic(
  async () => (await import("@/features/whatsapp/order-start")).WhatsappOrderNew,
);

/** ONL-04 / ONL-26: a phone order, or one started from a WhatsApp conversation. */
export function OrderNew({
  conversationId,
  lines,
}: {
  conversationId: string | null;
  lines: readonly PrefillLine[];
}) {
  return conversationId ? (
    <WhatsappOrderNew conversationId={conversationId} lines={lines} />
  ) : (
    <PhoneOrderNew />
  );
}

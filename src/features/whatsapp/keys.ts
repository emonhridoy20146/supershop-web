// Kept apart from the inbox screen so the phone-order page can use them without loading the
// inbox (05 §11).

/** ONL-26: the WhatsApp inbox page. */
export const WHATSAPP_INBOX = "/online-orders/whatsapp";

export const inboxKeys = {
  all: ["whatsapp-inbox"] as const,
  one: (id: string) => ["whatsapp-inbox", id] as const,
  suggestions: (id: string) => ["whatsapp-inbox", id, "suggestions"] as const,
};

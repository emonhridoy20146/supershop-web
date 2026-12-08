import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PhoneOrderNew } from "@/features/orders/phone-order";
import { prefillLines } from "@/features/whatsapp/model";
import { WhatsappOrderNew } from "@/features/whatsapp/order-start";

export const metadata: Metadata = { title: "Phone order" };

const asList = (value: string | string[] | undefined): string[] =>
  value === undefined ? [] : [value].flat();

/** `?conversation=<id>&line=…`: the order is keyed from a WhatsApp conversation (ONL-26). */
export default async function Page({ searchParams }: PageProps<"/online-orders/new">) {
  const query = await searchParams;
  const [conversation] = asList(query.conversation);
  return (
    <RequirePermission anyOf={["order.create"]}>
      {conversation ? (
        <WhatsappOrderNew conversationId={conversation} lines={prefillLines(asList(query.line))} />
      ) : (
        <PhoneOrderNew />
      )}
    </RequirePermission>
  );
}

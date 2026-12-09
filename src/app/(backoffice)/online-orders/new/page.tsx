import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { OrderNew } from "@/features/orders/order-new";
import { prefillLines } from "@/features/whatsapp/model";

export const metadata: Metadata = { title: "Phone order" };

const asList = (value: string | string[] | undefined): string[] =>
  value === undefined ? [] : [value].flat();

/** `?conversation=<id>&line=…`: the order is keyed from a WhatsApp conversation (ONL-26). */
export default async function Page({ searchParams }: PageProps<"/online-orders/new">) {
  const query = await searchParams;
  const [conversation] = asList(query.conversation);
  return (
    <RequirePermission anyOf={["order.create"]}>
      <OrderNew
        conversationId={conversation ?? null}
        lines={conversation ? prefillLines(asList(query.line)) : []}
      />
    </RequirePermission>
  );
}

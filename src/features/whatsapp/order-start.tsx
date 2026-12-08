"use client";

import type {
  CatalogSearchResultDto,
  CustomerDto,
  WhatsappConversationDetailDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/page-header";
import { ErrorState, PageSkeleton } from "@/components/states";
import {
  emptyPhoneOrder,
  PhoneOrderNew,
  type PhoneOrderLine,
  type PhoneOrderStart,
} from "@/features/orders/phone-order";
import { api } from "@/lib/api";
import { inboxKeys, WHATSAPP_INBOX } from "./inbox";
import type { PrefillLine } from "./model";

/** The product of one chosen line at the conversation's branch, or null if not for sale. */
async function itemOf(line: PrefillLine, branchId: string): Promise<PhoneOrderLine | null> {
  const found = await api.get<CatalogSearchResultDto[]>("/catalog/search", {
    branchId,
    query: { q: line.sku },
  });
  const item = found.find((entry) => entry.variantId === line.variantId && entry.sellable);
  return item ? { item, qtyMilli: line.qtyMilli } : null;
}

async function startOf(
  conversationId: string,
  lines: readonly PrefillLine[],
): Promise<PhoneOrderStart> {
  const conversation = await api.get<WhatsappConversationDetailDto>(
    `/whatsapp-inbox/${encodeURIComponent(conversationId)}`,
  );
  const branchId = conversation.branch.id;
  const [customer, items] = await Promise.all([
    conversation.customer
      ? api.get<CustomerDto>(`/customers/${conversation.customer.id}`, { branchId })
      : Promise.resolve(null),
    Promise.all(lines.map((line) => itemOf(line, branchId))),
  ]);
  const found = items.filter((item): item is PhoneOrderLine => item !== null);
  return {
    conversationId: conversation.id,
    branch: conversation.branch,
    missing: lines.length - found.length,
    form: {
      ...emptyPhoneOrder(),
      source: "whatsapp",
      customer,
      newPhone: customer ? "" : conversation.phone,
      newName: customer ? "" : (conversation.profileName ?? ""),
      lines: found,
    },
  };
}

/** ONL-26 (D-208): the phone-order form, filled from a WhatsApp conversation. */
export function WhatsappOrderNew({
  conversationId,
  lines,
}: {
  conversationId: string;
  lines: readonly PrefillLine[];
}) {
  const start = useQuery({
    queryKey: [...inboxKeys.one(conversationId), "order-start", lines],
    queryFn: () => startOf(conversationId, lines),
    staleTime: Infinity,
    gcTime: 0,
  });
  if (!start.data)
    return (
      <>
        <PageHeader
          title="Order from WhatsApp"
          breadcrumbs={[
            { label: "WhatsApp", href: WHATSAPP_INBOX },
            { label: "Conversation", href: `${WHATSAPP_INBOX}/${conversationId}` },
            { label: "Order" },
          ]}
        />
        {start.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={start.error} onRetry={() => void start.refetch()} />
        )}
      </>
    );
  return <PhoneOrderNew start={start.data} />;
}

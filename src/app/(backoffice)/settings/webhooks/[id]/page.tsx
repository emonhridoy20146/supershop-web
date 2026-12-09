import type { Metadata } from "next";
import { WebhookPage } from "@/features/integrations/webhook-page";

export const metadata: Metadata = { title: "Webhook" };

export default async function Page({ params }: PageProps<"/settings/webhooks/[id]">) {
  const { id } = await params;
  return <WebhookPage id={id} />;
}

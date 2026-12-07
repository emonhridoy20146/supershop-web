import type { Metadata } from "next";
import { WebhooksList } from "@/features/integrations/webhooks";

export const metadata: Metadata = { title: "Webhooks" };

export default function Page() {
  return <WebhooksList />;
}

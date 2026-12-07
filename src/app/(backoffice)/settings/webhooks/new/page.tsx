import type { Metadata } from "next";
import { WebhookNew } from "@/features/integrations/webhooks";

export const metadata: Metadata = { title: "Add webhook" };

export default function Page() {
  return <WebhookNew />;
}

import type { Metadata } from "next";
import { WebhookNew } from "@/features/integrations/webhook-new";

export const metadata: Metadata = { title: "Add webhook" };

export default function Page() {
  return <WebhookNew />;
}
